import type { CalendarEventMutationPort } from '../shared/event/event-service';
import { formatDateKey } from '../shared/event/model-utils';
import { TIMELINK_EVENT_KEY } from '../shared/frontmatter/file-frontmatter';
import { KANBAN_BOARD_COLOR_KEY } from '../shared/frontmatter/kanban-frontmatter';
import { SerialTaskQueue } from '../shared/utils/serial-task-queue';
import { ViewRenderLifecycle } from '../shared/view/mounted-item-view';
import { KANBAN_ICON, KANBAN_VIEW_TYPE } from './constants';
import { parseBoardStateFromViewData, serializeKanbanBoard } from './services/board-markdown';
import {
	applyBoardColorChange,
	applyBoardMutation,
	type CrossBoardSourceCardRef,
	type KanbanViewServiceContext,
	removeCardForExternalMove,
	removeCardFromBoardFile,
	updateBoardSettings,
} from './services/board-mutations';
import {
	type BoardMutation,
	buildCardDerivedState,
	findCardById,
} from './services/board-operations';
import { type KanbanViewMode, resolveKanbanViewMode } from './services/board-settings';
import {
	cardFileHasEventLink,
	registerKanbanCardEventIndicatorRefresh,
	resolveLinkedCardFile,
} from './services/card-link-resolver';
import { buildKanbanRootActionHandlers } from './services/root-actions';
import type { KanbanBoard, KanbanBoardSettings, KanbanBoardSettingsView } from './types';
import { KanbanRoot } from './view/KanbanRoot';
import { openBoardSettingsModal } from './view/board-settings-modal';
import { buildPaneMenuActionDescriptors, syncHeaderButtons } from './view/header-actions';
import {
	Menu,
	Notice,
	TextFileView,
	type TFile,
	type ViewStateResult,
	type WorkspaceLeaf,
} from 'obsidian';
import { render } from 'preact';

export type KanbanViewPluginContext = {
	app: TextFileView['app'];
	calendar?: CalendarEventMutationPort;
	kanbanManager?: {
		openAsMarkdown: (leaf: WorkspaceLeaf, options?: { readOnly?: boolean }) => Promise<void>;
	};
};

export class KanbanView extends TextFileView implements KanbanBoardSettingsView {
	board: KanbanBoard | null = null;
	private viewMode: KanbanViewMode = 'board';
	private showAddLaneForm = false;
	private addLaneAnchorRect: DOMRect | null = null;
	private addLaneAnchorEl: HTMLElement | null = null;
	private actionButtons: Record<string, HTMLElement> = {};
	private linkedCardPaths: ReadonlySet<string> = new Set();
	private cardTitleById = new Map<string, string>();
	private cardHasEventById = new Map<string, boolean>();
	private readonly mutationQueue = new SerialTaskQueue();
	private readonly cardActionLocks = new Set<string>();
	private readonly renderLifecycle = new ViewRenderLifecycle();
	private indicatorCleanup: (() => void) | null = null;
	private lastSerializedBoard: KanbanBoard | null = null;
	private serviceContext: KanbanViewServiceContext | null = null;
	private rootActionHandlers: ReturnType<typeof buildKanbanRootActionHandlers> | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: KanbanViewPluginContext,
	) {
		super(leaf);
	}

	getViewType(): string {
		return KANBAN_VIEW_TYPE;
	}

	getIcon(): string {
		return KANBAN_ICON;
	}

	getDisplayText(): string {
		return this.file ? this.file.basename : 'Kanban';
	}

	getBoardSettings(): KanbanBoardSettings {
		return this.board?.settings ?? {};
	}

	async updateBoardSettings(partial: KanbanBoardSettings): Promise<void> {
		const expectedFilePath = this.file?.path;
		if (!expectedFilePath) {
			throw new Error('Cannot update kanban board settings without a file.');
		}
		await this.mutationQueue.run(() =>
			updateBoardSettings(this.getServiceContext(), partial, expectedFilePath),
		);
	}

	async applyBoardColorChange(color: string | undefined): Promise<void> {
		const expectedFilePath = this.file?.path;
		if (!expectedFilePath) {
			new Notice('Kanban board file not found.');
			return;
		}
		await this.mutationQueue.run(() =>
			applyBoardColorChange(this.getServiceContext(), color, expectedFilePath),
		);
	}

	openAddLaneForm(): void {
		const anchor = this.actionButtons['add-list'] ?? null;
		this.addLaneAnchorEl = anchor;
		this.addLaneAnchorRect = anchor?.getBoundingClientRect() ?? null;
		this.showAddLaneForm = !this.showAddLaneForm;
		this.renderBoard();
	}

	override onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		if (!this.board) return;
		const descriptors = buildPaneMenuActionDescriptors({
			onOpenMarkdown: () => {
				void this.openAsMarkdown();
			},
			onOpenBoardSettings: () => {
				openBoardSettingsModal({ app: this.app }, this);
			},
		});
		menu.addSeparator();
		for (const descriptor of descriptors) {
			menu.addItem((item) => {
				item.setTitle(descriptor.title).setIcon(descriptor.icon).onClick(descriptor.onClick);
			});
		}
	}

	override getState(): Record<string, unknown> {
		const baseState = super.getState();
		return {
			...baseState,
			viewMode: this.viewMode,
		};
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		const record = (state && typeof state === 'object' ? state : {}) as {
			viewMode?: unknown;
		};
		this.viewMode = resolveKanbanViewMode(record.viewMode, this.viewMode);
		this.syncHeader();
		this.renderBoard();
	}

	getViewData(): string {
		if (this.board && this.board !== this.lastSerializedBoard) {
			this.data = serializeKanbanBoard(this.board, this.data);
			this.lastSerializedBoard = this.board;
		}
		return this.data;
	}

	setViewData(data: string, clear: boolean): void {
		if (clear) {
			this.board = null;
			this.lastSerializedBoard = null;
			this.showAddLaneForm = false;
			this.addLaneAnchorRect = null;
			this.addLaneAnchorEl = null;
		}
		this.data = data;
		this.board = parseBoardStateFromViewData({
			app: this.app,
			file: this.file,
			data,
		});
		this.lastSerializedBoard = this.board;
		this.refreshDerivedCardState();
		this.syncHeader();
		this.renderBoard();
	}

	clear(): void {
		this.board = null;
		this.lastSerializedBoard = null;
		this.data = '';
		this.showAddLaneForm = false;
		this.linkedCardPaths = new Set();
		this.cardTitleById = new Map();
		this.cardHasEventById = new Map();
		this.renderBoard();
	}

	override async onOpen(): Promise<void> {
		const openToken = this.renderLifecycle.beginOpen();
		await super.onOpen();
		if (!this.renderLifecycle.canRender(openToken)) return;
		this.indicatorCleanup?.();
		this.indicatorCleanup = registerKanbanCardEventIndicatorRefresh(
			this.app,
			() => this.linkedCardPaths,
			() => {
				this.refreshDerivedCardState();
				this.renderBoard();
			},
		);
		this.syncHeader();
		this.renderBoard();
	}

	override async onClose(): Promise<void> {
		const closeToken = this.renderLifecycle.beginClose();
		this.indicatorCleanup?.();
		this.indicatorCleanup = null;
		this.actionButtons = {};
		if (this.renderLifecycle.canUnmount(closeToken)) {
			render(null, this.contentEl);
		}
		await super.onClose();
	}

	private refreshDerivedCardState(): void {
		const sourcePath = this.file?.path ?? '';
		const derived = buildCardDerivedState(this.board, (title) => {
			if (!sourcePath) return null;
			const linkedCardFile = resolveLinkedCardFile(this.app, sourcePath, title);
			if (!linkedCardFile) return null;
			return {
				path: linkedCardFile.path,
				hasEvent: cardFileHasEventLink(this.app, linkedCardFile, TIMELINK_EVENT_KEY),
			};
		});
		this.cardTitleById = derived.titleById;
		this.cardHasEventById = derived.hasEventById;
		this.linkedCardPaths = derived.linkedPaths;
	}

	private async openAsMarkdown(options: { readOnly?: boolean } = {}): Promise<void> {
		if (!this.plugin.kanbanManager) return;
		try {
			await this.plugin.kanbanManager.openAsMarkdown(this.leaf, options);
		} catch (error) {
			console.error('Failed to open board as Markdown', error);
			new Notice('Failed to open as Markdown.');
		}
	}

	private syncHeader(): void {
		syncHeaderButtons({
			containerEl: this.containerEl,
			actionButtons: this.actionButtons,
			settings: this.board?.settings,
			boardColor: this.board?.settings?.[KANBAN_BOARD_COLOR_KEY],
			isAddLaneFormOpen: this.showAddLaneForm,
			addAction: (icon, title, callback) => this.addAction(icon, title, callback),
			onOpenBoardSettings: () => openBoardSettingsModal({ app: this.app }, this),
			onOpenMarkdown: () => {
				void this.openAsMarkdown();
			},
			onOpenAddLaneForm: () => this.openAddLaneForm(),
			onCloseAddLaneForm: () => {
				this.showAddLaneForm = false;
				this.renderBoard();
			},
			getViewMode: () => this.viewMode,
			onSetView: (nextMode) => {
				this.viewMode = nextMode;
				this.renderBoard();
				this.app.workspace.requestSaveLayout();
			},
		});
	}

	private getServiceContext(): KanbanViewServiceContext {
		if (this.serviceContext) {
			return this.serviceContext;
		}
		this.serviceContext = {
			app: this.app,
			getFile: () => this.file,
			getBoard: () => this.board,
			setBoard: (nextBoard) => {
				this.board = nextBoard;
				this.refreshDerivedCardState();
			},
			persist: async () => {
				const targetFile = this.file;
				const boardToSave = this.board;
				if (!targetFile || !boardToSave) return;
				const serialized = serializeKanbanBoard(boardToSave, this.data);
				if (this.file?.path !== targetFile.path) return;
				const previousData = this.data;
				const previousSerializedBoard = this.lastSerializedBoard;
				this.data = serialized;
				this.lastSerializedBoard = boardToSave;
				try {
					await this.save();
				} catch (error) {
					if (this.file?.path === targetFile.path && this.data === serialized) {
						this.data = previousData;
						this.lastSerializedBoard = previousSerializedBoard;
					}
					throw error;
				}
			},
			syncDataFrontmatterColor: async (file: TFile) => {
				if (this.file?.path !== file.path) return;
				const nextData = await this.app.vault.read(file);
				if (this.file?.path !== file.path) return;
				this.data = nextData;
				this.lastSerializedBoard = null;
			},
			render: () => {
				this.renderBoard();
			},
			syncHeaderButtons: () => {
				this.syncHeader();
			},
			getCardTitle: (cardId) => {
				if (this.cardTitleById.has(cardId)) {
					return this.cardTitleById.get(cardId) ?? null;
				}
				return this.board ? (findCardById(this.board, cardId)?.title ?? null) : null;
			},
			calendar: this.plugin.calendar ?? null,
			getTodayDateKey: () => formatDateKey(new Date()),
			applyBoardMutation: (mutate: BoardMutation) => {
				const expectedFilePath = this.file?.path;
				if (!expectedFilePath) return Promise.resolve(false);
				return this.mutationQueue.run(() =>
					applyBoardMutation(this.getServiceContext(), mutate, expectedFilePath),
				);
			},
			removeCardFromSourceBoard: async (target: CrossBoardSourceCardRef) => {
				const existingLeaves = this.app.workspace.getLeavesOfType(KANBAN_VIEW_TYPE);
				for (const leaf of existingLeaves) {
					const view = leaf.view;
					if (view instanceof KanbanView && view.file?.path === target.sourceBoardPath) {
						const removed = await view.removeExternalCard(target);
						if (!removed && view.file?.path !== target.sourceBoardPath) {
							return removeCardFromBoardFile(this.app, target);
						}
						return removed;
					}
				}
				return removeCardFromBoardFile(this.app, target);
			},
			cardActionLocks: this.cardActionLocks,
			notice: (message) => {
				new Notice(message);
			},
		};
		return this.serviceContext;
	}

	private getRootActionHandlers() {
		if (!this.rootActionHandlers) {
			this.rootActionHandlers = buildKanbanRootActionHandlers(this.getServiceContext(), () => {
				this.showAddLaneForm = false;
				this.renderBoard();
			});
		}
		return this.rootActionHandlers;
	}

	async removeExternalCard(target: CrossBoardSourceCardRef): Promise<boolean> {
		return this.mutationQueue.run(() =>
			removeCardForExternalMove(this.getServiceContext(), target),
		);
	}

	private renderBoard(): void {
		if (!this.renderLifecycle.canRender()) return;
		const actions = this.getRootActionHandlers();
		render(
			<KanbanRoot
				markdownContext={{
					app: this.app,
					sourcePath: this.file?.path ?? '',
				}}
				board={this.board}
				viewMode={this.viewMode}
				showAddLaneForm={this.showAddLaneForm}
				addLaneAnchorRect={this.addLaneAnchorRect}
				addLaneAnchorEl={this.addLaneAnchorEl}
				cardHasEventById={this.cardHasEventById}
				{...actions}
			/>,
			this.contentEl,
		);
	}
}

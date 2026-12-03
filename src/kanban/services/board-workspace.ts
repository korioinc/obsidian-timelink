import { isKanbanCandidateFile as isSharedKanbanCandidateFile } from '../../shared/kanban/board-index';
import { getLeafFilePath, runActionWithErrorNotice } from '../../shared/view/workspace-navigation';
import { KANBAN_ICON, KANBAN_VIEW_TYPE } from '../constants';
import { around, invokeAround } from '../utils/around';
import { KanbanView, type KanbanViewPluginContext } from '../view';
import { openCreateKanbanModal } from '../view/create-board-modal';
import { buildKanbanBoardMarkdown, isKanbanBoard } from './board-markdown';
import {
	inspectKanbanBoardFile,
	readCachedKanbanMarker,
	resolveKanbanBoardCreation,
	resolveKanbanOpenDecision,
} from './board-policy';
import {
	findOpenKanbanLeafByPath,
	KanbanMarkdownModeTracker,
	openTrackedMarkdownView,
} from './workspace-session';
import { type App, type Menu, TFile, TFolder, type ViewState, WorkspaceLeaf } from 'obsidian';

const isKanbanCandidateFile = (file: unknown): file is TFile =>
	file instanceof TFile && isSharedKanbanCandidateFile(file);

type KanbanWorkspacePluginContext = KanbanViewPluginContext & {
	isKanbanEnabled: () => boolean;
	register: (cb: () => unknown) => void;
	registerView: (type: string, viewCreator: (leaf: WorkspaceLeaf) => KanbanView) => void;
	registerEvent: (eventRef: ReturnType<App['workspace']['on']>) => void;
};

type WorkspaceManagerOptions = {
	detachedViewTypesOnDisable?: string[];
};

export class KanbanWorkspaceManager {
	private readonly markdownModeTracker = new KanbanMarkdownModeTracker();
	private unpatchSetViewState: (() => void) | null = null;
	private disposed = false;

	constructor(
		private readonly plugin: KanbanWorkspacePluginContext,
		private readonly options: WorkspaceManagerOptions = {},
	) {}

	async createBoard(title: string, folderPath?: string): Promise<TFile> {
		const resolution = resolveKanbanBoardCreation(title, folderPath, (path) =>
			this.plugin.app.vault.getAbstractFileByPath(path),
		);
		const markdown = buildKanbanBoardMarkdown();
		return this.plugin.app.vault.create(resolution.path, markdown);
	}

	async openBoard(file: TFile): Promise<void> {
		const leaf = this.findLeafForFile(file.path) ?? this.plugin.app.workspace.getLeaf(false);
		this.markdownModeTracker.clear(leaf);
		const baseState = (leaf.view?.getState?.() as Record<string, unknown> | undefined) ?? {};
		await leaf.setViewState({
			type: KANBAN_VIEW_TYPE,
			active: true,
			state: { ...baseState, file: file.path },
		});
	}

	async openAsMarkdown(leaf: WorkspaceLeaf, options: { readOnly?: boolean } = {}): Promise<void> {
		await openTrackedMarkdownView(this.markdownModeTracker, leaf, {
			readOnly: Boolean(options.readOnly),
		});
	}

	registerView(): void {
		this.plugin.registerView(KANBAN_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
			return new KanbanView(leaf, this.plugin);
		});
	}

	registerWorkspaceHooks(): void {
		const { plugin, markdownModeTracker } = this;
		const app = plugin.app;
		const isActive = () => !this.disposed && plugin.isKanbanEnabled();

		this.unpatchSetViewState?.();
		this.unpatchSetViewState = around(WorkspaceLeaf.prototype, {
			setViewState(original) {
				return async function (this: WorkspaceLeaf, state: ViewState, ...rest: unknown[]) {
					if (!isActive() || state.type !== 'markdown') {
						return invokeAround(original, this, [state, ...rest]);
					}

					const nextStateRecord = (state.state ?? {}) as { file?: unknown; filePath?: unknown };
					const filePath =
						typeof nextStateRecord.file === 'string'
							? nextStateRecord.file
							: typeof nextStateRecord.filePath === 'string'
								? nextStateRecord.filePath
								: null;
					if (!filePath) {
						return invokeAround(original, this, [state, ...rest]);
					}

					const abstract = app.vault.getAbstractFileByPath(filePath);
					if (!isKanbanCandidateFile(abstract)) {
						return invokeAround(original, this, [state, ...rest]);
					}

					if (markdownModeTracker.get(this, abstract.path)) {
						return invokeAround(original, this, [state, ...rest]);
					}

					const cachedMarker = readCachedKanbanMarker(app.metadataCache.getFileCache(abstract));
					const decision = resolveKanbanOpenDecision(abstract.extension, cachedMarker);
					if (decision === 'allow') {
						const redirected: ViewState = {
							...state,
							type: KANBAN_VIEW_TYPE,
							state: { ...nextStateRecord, file: abstract.path },
						};
						return invokeAround(original, this, [redirected, ...rest]);
					}

					const result = await invokeAround(original, this, [state, ...rest]);
					if (
						decision === 'inspect' &&
						isActive() &&
						!markdownModeTracker.get(this, abstract.path)
					) {
						try {
							const markdown = await app.vault.cachedRead(abstract);
							if (
								isActive() &&
								isKanbanBoard(markdown) &&
								getLeafFilePath(this) === abstract.path &&
								this.getViewState().type === 'markdown' &&
								!markdownModeTracker.get(this, abstract.path)
							) {
								await invokeAround(original, this, [
									{
										...state,
										type: KANBAN_VIEW_TYPE,
										state: { ...nextStateRecord, file: abstract.path },
									},
									...rest,
								]);
							}
						} catch (error) {
							console.error('Failed to inspect potential kanban board on open', error);
						}
					}
					return result;
				};
			},
		});
		this.plugin.register(() => this.dispose());

		this.plugin.registerEvent(
			app.workspace.on('file-open', (file) => {
				if (this.disposed || !this.plugin.isKanbanEnabled()) return;
				if (!isKanbanCandidateFile(file)) return;
				const leaf = app.workspace.getMostRecentLeaf?.() ?? app.workspace.getLeaf(false);
				if (!leaf) return;
				if (getLeafFilePath(leaf) !== file.path) return;
				if (this.markdownModeTracker.get(leaf, file.path)) return;
				const currentType = leaf.getViewState().type;
				if (currentType === KANBAN_VIEW_TYPE || currentType !== 'markdown') return;

				void this.promoteMarkdownLeafIfKanban(leaf, file, { active: true }).catch((error) => {
					console.error('Failed to restore kanban view on file-open', error);
				});
			}),
		);

		this.plugin.registerEvent(
			app.workspace.on('file-menu', (menu: Menu, file) => {
				if (!this.plugin.isKanbanEnabled()) return;
				if (file instanceof TFolder) {
					menu.addItem((item) => {
						item
							.setTitle('Create kanban board')
							.setIcon(KANBAN_ICON)
							.onClick(() => {
								openCreateKanbanModal({ app, kanbanManager: this }, file.path);
							});
					});
					return;
				}
				if (isKanbanCandidateFile(file) && this.isCandidateKanbanFileSync(file)) {
					this.addOpenBoardMenuItem(menu, file, 'Failed to open board from file menu');
				}
			}),
		);

		this.plugin.registerEvent(
			app.workspace.on('editor-menu', (menu: Menu, _editor, ctx) => {
				if (!this.plugin.isKanbanEnabled()) return;
				const file = ctx.file;
				if (!isKanbanCandidateFile(file) || !this.isCandidateKanbanFileSync(file)) return;
				this.addOpenBoardMenuItem(menu, file, 'Failed to open board from editor menu');
			}),
		);

		app.workspace.onLayoutReady(() => {
			if (!this.disposed && this.plugin.isKanbanEnabled()) {
				void this.restoreKanbanLeaves();
			}
		});
	}

	async restoreKanbanLeaves(): Promise<void> {
		if (this.disposed || !this.plugin.isKanbanEnabled()) return;
		const app = this.plugin.app;
		const markdownLeaves = app.workspace.getLeavesOfType('markdown');
		for (const leaf of markdownLeaves) {
			if (this.disposed || !this.plugin.isKanbanEnabled()) return;
			const filePath = getLeafFilePath(leaf);
			if (!filePath) continue;
			const abstract = app.vault.getAbstractFileByPath(filePath);
			if (!isKanbanCandidateFile(abstract)) continue;
			if (this.markdownModeTracker.get(leaf, abstract.path)) continue;
			try {
				await this.promoteMarkdownLeafIfKanban(leaf, abstract);
			} catch (error) {
				console.error('Failed to restore kanban leaf', error);
			}
		}
	}

	async syncEnabled(enabled: boolean): Promise<void> {
		if (this.disposed) return;
		if (enabled) {
			await this.restoreKanbanLeaves();
			return;
		}
		this.markdownModeTracker.clearAll();
		const app = this.plugin.app;
		const viewTypesToDetach = new Set([
			KANBAN_VIEW_TYPE,
			...(this.options.detachedViewTypesOnDisable ?? []),
		]);
		for (const viewType of viewTypesToDetach) {
			for (const leaf of app.workspace.getLeavesOfType(viewType)) {
				try {
					if (viewType === KANBAN_VIEW_TYPE) {
						const filePath = getLeafFilePath(leaf);
						if (filePath) {
							await leaf.setViewState({
								type: 'markdown',
								state: { file: filePath },
							});
							continue;
						}
					}
					leaf.detach();
				} catch (error) {
					console.error('Failed to reset kanban leaf on disable', error);
				}
			}
		}
	}

	dispose(): void {
		this.disposed = true;
		this.unpatchSetViewState?.();
		this.unpatchSetViewState = null;
		this.markdownModeTracker.clearAll();
	}

	private addOpenBoardMenuItem(menu: Menu, file: TFile, errorLabel: string): void {
		menu.addItem((item) => {
			item
				.setTitle('Open as kanban board')
				.setIcon(KANBAN_ICON)
				.onClick(() => {
					void runActionWithErrorNotice(errorLabel, 'Failed to open kanban board.', () =>
						this.openBoard(file),
					);
				});
		});
	}

	private async promoteMarkdownLeafIfKanban(
		leaf: WorkspaceLeaf,
		file: TFile,
		options: { active?: boolean } = {},
	): Promise<void> {
		const app = this.plugin.app;
		const cachedMarker = readCachedKanbanMarker(app.metadataCache.getFileCache(file));
		const isBoard = await inspectKanbanBoardFile(file.extension, cachedMarker, () =>
			app.vault.cachedRead(file),
		);
		if (!isBoard || this.disposed || !this.plugin.isKanbanEnabled()) return;
		if (getLeafFilePath(leaf) !== file.path) return;
		if (leaf.getViewState().type !== 'markdown') return;
		if (this.markdownModeTracker.get(leaf, file.path)) return;
		const state = (leaf.view?.getState?.() as Record<string, unknown> | undefined) ?? {};
		await leaf.setViewState({
			type: KANBAN_VIEW_TYPE,
			...(options.active !== undefined ? { active: options.active } : {}),
			state: { ...state, file: file.path },
		});
	}

	private isCandidateKanbanFileSync(file: TFile): boolean {
		const decision = resolveKanbanOpenDecision(
			file.extension,
			readCachedKanbanMarker(this.plugin.app.metadataCache.getFileCache(file)),
		);
		return (
			decision === 'allow' || (decision === 'inspect' && file.extension.toLowerCase() === 'kanban')
		);
	}

	private findLeafForFile(filePath: string): WorkspaceLeaf | null {
		const activeLeaf =
			this.plugin.app.workspace.getMostRecentLeaf?.() ?? this.plugin.app.workspace.getLeaf(false);
		if (activeLeaf && getLeafFilePath(activeLeaf) === filePath) {
			return activeLeaf;
		}
		return (
			findOpenKanbanLeafByPath(this.plugin.app, filePath, 'markdown') ??
			findOpenKanbanLeafByPath(this.plugin.app, filePath)
		);
	}
}

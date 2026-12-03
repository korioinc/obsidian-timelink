import { getLeafFilePath } from '../../shared/view/workspace-navigation';
import { KANBAN_VIEW_TYPE } from '../constants';
import type { App, WorkspaceLeaf } from 'obsidian';

type KanbanMarkdownMode = 'readonly' | 'editing';

type TrackedMarkdownMode = {
	filePath: string;
	mode: KanbanMarkdownMode;
	token: number;
};

type MarkdownModeTransition = {
	leaf: WorkspaceLeaf;
	token: number;
	previous: TrackedMarkdownMode | null;
};

type KanbanRibbonDescriptor = {
	key: string;
	icon: string;
	title: string;
	onClick: () => void;
};

type RibbonHost = {
	addRibbonIcon(icon: string, title: string, callback: () => void): HTMLElement;
};

export class KanbanMarkdownModeTracker {
	private modesByLeaf = new WeakMap<WorkspaceLeaf, TrackedMarkdownMode>();
	private nextToken = 0;

	set(
		leaf: WorkspaceLeaf,
		filePath: string,
		mode: KanbanMarkdownMode,
	): MarkdownModeTransition | null {
		if (!leaf || !filePath) return null;
		const previous = this.modesByLeaf.get(leaf) ?? null;
		this.nextToken += 1;
		this.modesByLeaf.set(leaf, { filePath, mode, token: this.nextToken });
		return { leaf, token: this.nextToken, previous };
	}

	get(leaf: WorkspaceLeaf, filePath: string): KanbanMarkdownMode | undefined {
		const tracked = this.modesByLeaf.get(leaf);
		if (!tracked) return undefined;
		if (tracked.filePath === filePath) return tracked.mode;
		this.modesByLeaf.delete(leaf);
		return undefined;
	}

	clear(leaf: WorkspaceLeaf): void {
		this.modesByLeaf.delete(leaf);
	}

	rollbackIfCurrent(transition: MarkdownModeTransition): void {
		if (this.modesByLeaf.get(transition.leaf)?.token !== transition.token) return;
		if (transition.previous) {
			this.modesByLeaf.set(transition.leaf, transition.previous);
		} else {
			this.modesByLeaf.delete(transition.leaf);
		}
	}

	clearAll(): void {
		this.modesByLeaf = new WeakMap<WorkspaceLeaf, TrackedMarkdownMode>();
	}
}

export const openTrackedMarkdownView = async (
	tracker: KanbanMarkdownModeTracker,
	leaf: WorkspaceLeaf,
	options: { readOnly: boolean },
): Promise<void> => {
	const state = (leaf.view?.getState?.() as { file?: string } | undefined) ?? {};
	const filePath = state.file;
	const transition = filePath
		? tracker.set(leaf, filePath, options.readOnly ? 'readonly' : 'editing')
		: null;

	try {
		await leaf.setViewState({
			type: 'markdown',
			state: options.readOnly ? { ...state, mode: 'preview' } : state,
		});
	} catch (error) {
		if (transition) tracker.rollbackIfCurrent(transition);
		throw error;
	}
};

export function findOpenKanbanLeafByPath(
	app: Pick<App, 'workspace'>,
	filePath: string,
	viewType: string = KANBAN_VIEW_TYPE,
): WorkspaceLeaf | null {
	const leaves = app.workspace.getLeavesOfType(viewType);
	for (const leaf of leaves) {
		if (getLeafFilePath(leaf) === filePath) {
			return leaf;
		}
	}
	return null;
}

export class KanbanRibbonController {
	private readonly iconsByKey = new Map<string, HTMLElement>();

	constructor(
		private readonly host: RibbonHost,
		private readonly descriptors: KanbanRibbonDescriptor[],
	) {}

	show(): void {
		for (const descriptor of this.descriptors) {
			if (this.iconsByKey.has(descriptor.key)) continue;
			const iconEl = this.host.addRibbonIcon(descriptor.icon, descriptor.title, descriptor.onClick);
			this.iconsByKey.set(descriptor.key, iconEl);
		}
	}

	hide(): void {
		for (const iconEl of this.iconsByKey.values()) {
			iconEl.remove();
		}
		this.iconsByKey.clear();
	}
}

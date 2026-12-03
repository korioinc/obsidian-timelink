import type { App } from 'obsidian';

export interface KanbanListItem {
	path: string;
	basename: string;
	folderDepth: number;
	mtime: number;
	kanbanColor?: string;
}

export type KanbanListPluginContext = {
	app: App;
	openKanbanBoard: (boardPath: string) => Promise<void>;
};

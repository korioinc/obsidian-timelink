import {
	KANBAN_BOARD_MAX_DEPTH,
	collectKanbanBoardEntries,
	type IndexedKanbanBoard,
	type KanbanIndexApp,
} from '../../shared/kanban/board-index';
import type { KanbanListItem } from '../types';

const sortKanbanListItems = (items: KanbanListItem[]): KanbanListItem[] =>
	[...items].sort(
		(a, b) =>
			a.basename.localeCompare(b.basename, undefined, { sensitivity: 'base' }) ||
			a.path.localeCompare(b.path),
	);

const toKanbanListItem = (entry: IndexedKanbanBoard): KanbanListItem => ({
	path: entry.path,
	basename: entry.basename,
	folderDepth: entry.folderDepth,
	mtime: entry.mtime,
	kanbanColor: entry.kanbanColor,
});

export const collectKanbanBoards = async (
	app: KanbanIndexApp,
	maxDepth = KANBAN_BOARD_MAX_DEPTH,
): Promise<KanbanListItem[]> => {
	const entries = await collectKanbanBoardEntries(app, maxDepth);
	return sortKanbanListItems(entries.map(toKanbanListItem));
};

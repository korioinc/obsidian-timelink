import {
	isKanbanCandidateFile,
	registerKanbanBoardRefresh,
	shouldRefreshKanbanBoardIndex,
	type KanbanBoardRefreshFileEvent,
} from '../../shared/kanban/board-index';
import { isPathInDirectory, normalizeVaultPath } from '../../shared/vault/register-vault-refresh';
import type { App, TAbstractFile } from 'obsidian';

const isCalendarFolderPath = (path: string | undefined, calendarFolderPath: string): boolean => {
	if (!path) return false;
	if (!normalizeVaultPath(calendarFolderPath)) {
		return path.toLowerCase().endsWith('.md');
	}
	return isPathInDirectory(path, calendarFolderPath);
};

type ShouldRefreshGanttDataParams = {
	app: App;
	file: TAbstractFile;
	event?: KanbanBoardRefreshFileEvent;
	oldPath?: string;
	calendarFolderPath: string;
	maxDepth: number;
	dependencyPaths: ReadonlySet<string>;
};

export const shouldRefreshGanttData = ({
	app,
	file,
	event,
	oldPath,
	calendarFolderPath,
	maxDepth,
	dependencyPaths,
}: ShouldRefreshGanttDataParams): boolean =>
	shouldRefreshKanbanBoardIndex({
		app,
		file,
		event,
		oldPath,
		maxDepth,
		trackedPaths: dependencyPaths,
		extraShouldRefresh: ({ file: candidate, event: candidateEvent, oldPath: prevPath }) =>
			isCalendarFolderPath(candidate.path, calendarFolderPath) ||
			isCalendarFolderPath(prevPath, calendarFolderPath) ||
			(isKanbanCandidateFile(candidate) && candidateEvent === 'create'),
	});

type RegisterGanttDataRefreshParams = {
	app: App;
	getCalendarFolderPath: () => string;
	maxDepth: number;
	getDependencyPaths: () => ReadonlySet<string>;
	onReload: () => void;
};

export const registerGanttDataRefresh = ({
	app,
	getCalendarFolderPath,
	maxDepth,
	getDependencyPaths,
	onReload,
}: RegisterGanttDataRefreshParams): (() => void) =>
	registerKanbanBoardRefresh({
		app,
		shouldRefresh: (refreshEvent) =>
			shouldRefreshGanttData({
				app,
				file: refreshEvent.file,
				event: refreshEvent.event,
				oldPath: refreshEvent.oldPath,
				calendarFolderPath: getCalendarFolderPath(),
				maxDepth,
				dependencyPaths: getDependencyPaths(),
			}),
		onReload,
	});

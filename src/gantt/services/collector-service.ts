import { resolveNormalizedEventDateRange } from '../../shared/event/date-range';
import { DEFAULT_EVENT_COLOR } from '../../shared/event/model-utils';
import { toEventFromFrontmatter } from '../../shared/event/note-calendar-utils';
import {
	readFrontmatterString,
	TIMELINK_EVENT_KEY,
} from '../../shared/frontmatter/file-frontmatter';
import {
	KANBAN_BOARD_MAX_DEPTH,
	collectKanbanBoardEntries,
	type IndexedKanbanBoard,
	type KanbanIndexApp,
	type KanbanIndexFile,
} from '../../shared/kanban/board-index';
import { extractKanbanCardFirstLines } from '../../shared/kanban/board-markdown-scan';
import { mapWithConcurrency } from '../../shared/utils/map-with-concurrency';
import { normalizeHexColor } from '../../shared/utils/normalize-hex-color';
import { extractFirstMarkdownOrWikiLinkPath } from '../../shared/utils/wiki-link';
import {
	isPathInDirectory,
	isTFileLike,
	normalizeVaultPath,
} from '../../shared/vault/register-vault-refresh';
import type { GanttBoardSchedule, GanttScheduleRow } from '../types';

const GANTT_BOARD_READ_CONCURRENCY = 4;

type GanttFile = KanbanIndexFile;

type GanttCollectionApp = KanbanIndexApp & {
	metadataCache: KanbanIndexApp['metadataCache'] & {
		getFirstLinkpathDest(path: string, sourcePath: string): unknown;
	};
};

type CollectGanttBoardSchedulesParams = {
	app: GanttCollectionApp;
	calendarFolderPath: string;
	maxDepth?: number;
};

const isInCalendarFolder = (filePath: string, calendarFolderPath: string): boolean => {
	if (!normalizeVaultPath(calendarFolderPath)) return true;
	return isPathInDirectory(filePath, calendarFolderPath);
};

const resolveLinkedDest = (
	app: GanttCollectionApp,
	rawLinkValue: string,
	sourcePath: string,
): GanttFile | null => {
	const linkPath = extractFirstMarkdownOrWikiLinkPath(rawLinkValue);
	if (!linkPath) return null;
	const target = app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath);
	return isTFileLike(target) ? target : null;
};

const collectGanttBoardSchedule = async (
	app: GanttCollectionApp,
	calendarFolderPath: string,
	board: IndexedKanbanBoard,
): Promise<GanttBoardSchedule> => {
	let markdown = board.markdown;
	if (markdown === undefined) {
		try {
			markdown = await app.vault.cachedRead(board.file);
		} catch (error) {
			console.warn(`Skipping unreadable kanban board for gantt: ${board.path}`, error);
			return {
				path: board.path,
				basename: board.basename,
				kanbanColor: board.kanbanColor,
				rows: [],
				dependencyPaths: [board.path],
			};
		}
	}
	const cardTitleLines = extractKanbanCardFirstLines(markdown);
	const rows: GanttScheduleRow[] = [];
	const dependencyPaths = new Set<string>();
	dependencyPaths.add(board.path);

	cardTitleLines.forEach((titleLine, cardIndex) => {
		const cardFile = resolveLinkedDest(app, titleLine, board.path);
		if (!cardFile) return;
		dependencyPaths.add(cardFile.path);

		const eventLink = readFrontmatterString(app, cardFile, TIMELINK_EVENT_KEY);
		if (!eventLink) return;
		const eventFile = resolveLinkedDest(app, eventLink, cardFile.path);
		if (!eventFile) return;
		dependencyPaths.add(eventFile.path);
		if (!isInCalendarFolder(eventFile.path, calendarFolderPath)) return;

		const eventFrontmatter = app.metadataCache.getFileCache(eventFile)?.frontmatter;
		if (!eventFrontmatter) return;
		const event = toEventFromFrontmatter(eventFrontmatter, eventFile.basename);
		const range = resolveNormalizedEventDateRange(event);
		if (!range) return;

		rows.push({
			id: `${board.path}::${cardIndex}::${eventFile.path}`,
			title: event.title || cardFile.basename,
			startKey: range.startKey,
			endKey: range.endKey,
			color: normalizeHexColor(event.color) ?? board.kanbanColor ?? DEFAULT_EVENT_COLOR,
		});
	});

	rows.sort(
		(a, b) =>
			a.startKey.localeCompare(b.startKey) ||
			a.endKey.localeCompare(b.endKey) ||
			a.title.localeCompare(b.title),
	);

	return {
		path: board.path,
		basename: board.basename,
		kanbanColor: board.kanbanColor,
		rows,
		dependencyPaths: Array.from(dependencyPaths).sort(),
	};
};

export const collectGanttBoardSchedules = async ({
	app,
	calendarFolderPath,
	maxDepth = KANBAN_BOARD_MAX_DEPTH,
}: CollectGanttBoardSchedulesParams): Promise<GanttBoardSchedule[]> => {
	const boards = await collectKanbanBoardEntries(app, maxDepth, {
		readConcurrency: GANTT_BOARD_READ_CONCURRENCY,
	});
	const schedules = await mapWithConcurrency(boards, GANTT_BOARD_READ_CONCURRENCY, (board) =>
		collectGanttBoardSchedule(app, calendarFolderPath, board),
	);
	return schedules.sort(
		(a, b) =>
			a.basename.localeCompare(b.basename, undefined, { sensitivity: 'base' }) ||
			a.path.localeCompare(b.path),
	);
};

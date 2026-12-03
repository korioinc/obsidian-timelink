import {
	removeFrontmatterKey,
	TIMELINK_EVENT_KEY,
} from '../../shared/frontmatter/file-frontmatter';
import {
	collectTopLevelFrontmatterKeys,
	extractFrontmatterBody,
	hasOnlyAllowedFrontmatterKeysAndEmptyBody,
} from '../../shared/frontmatter/markdown-frontmatter';
import { serializeKanbanBoard } from './board-markdown';
import {
	type BrokenEventLink,
	type CleanupApp,
	type CleanupBoardSource,
	type CleanupFile,
	discoverStartupCleanupCandidates,
	uniqueFiles,
} from './startup-cleanup-discovery';
import {
	normalizeEventTargetPath as normalizeMarkdownEventTargetPath,
	unlinkBoardCardLinks,
} from './startup-cleanup-markdown';
import type { App, TFile } from 'obsidian';

type StartupCleanupResult = {
	brokenEventLinks: number;
	eventsDeleted: number;
	cardNotesDeleted: number;
	cardEventLinksRemoved: number;
	kanbanCardLinksCleared: number;
	kanbanBoardsUpdated: number;
};

const EMPTY_STARTUP_CLEANUP_RESULT: StartupCleanupResult = {
	brokenEventLinks: 0,
	eventsDeleted: 0,
	cardNotesDeleted: 0,
	cardEventLinksRemoved: 0,
	kanbanCardLinksCleared: 0,
	kanbanBoardsUpdated: 0,
};

const hasStartupCleanupChanges = (result: StartupCleanupResult): boolean =>
	result.eventsDeleted > 0 ||
	result.cardNotesDeleted > 0 ||
	result.cardEventLinksRemoved > 0 ||
	result.kanbanCardLinksCleared > 0;

const isDisposableCardMarkdown = (markdown: string): boolean => {
	const frontmatterBody = extractFrontmatterBody(markdown);
	if (!frontmatterBody) return false;
	const keys = collectTopLevelFrontmatterKeys(frontmatterBody);
	return (
		keys.length > 0 &&
		keys.every((key) => key === TIMELINK_EVENT_KEY) &&
		hasOnlyAllowedFrontmatterKeysAndEmptyBody(markdown, [TIMELINK_EVENT_KEY])
	);
};

async function readUnchangedLiveMarkdown<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	readMarkdown: (file: TFileLike) => Promise<string>,
	file: TFileLike,
): Promise<string | null> {
	if (app.vault.getAbstractFileByPath(file.path) !== file) return null;
	try {
		const expectedMarkdown = await readMarkdown(file);
		const freshMarkdown = await app.vault.read(file);
		if (app.vault.getAbstractFileByPath(file.path) !== file) return null;
		return freshMarkdown === expectedMarkdown ? freshMarkdown : null;
	} catch (error) {
		console.error(`Failed to revalidate startup cleanup target: ${file.path}`, error);
		return null;
	}
}

async function cardMatchesDisposableSnapshot<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	readMarkdown: (file: TFileLike) => Promise<string>,
	cardFile: TFileLike,
): Promise<boolean> {
	const freshMarkdown = await readUnchangedLiveMarkdown(app, readMarkdown, cardFile);
	return freshMarkdown !== null && isDisposableCardMarkdown(freshMarkdown);
}

async function eventMatchesDisposableSnapshot<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	readMarkdown: (file: TFileLike) => Promise<string>,
	eventFile: TFileLike,
): Promise<boolean> {
	const freshMarkdown = await readUnchangedLiveMarkdown(app, readMarkdown, eventFile);
	if (freshMarkdown === null || freshMarkdown.trim()) return false;
	const currentFrontmatter = app.metadataCache.getFileCache(eventFile)?.frontmatter;
	return !currentFrontmatter || Object.keys(currentFrontmatter).length === 0;
}

async function collectDisposableCardPaths<TFileLike extends CleanupFile>(
	cardFiles: TFileLike[],
	brokenLinks: BrokenEventLink<TFileLike>[],
	readMarkdown: (file: TFileLike) => Promise<string>,
	signal?: AbortSignal,
): Promise<Set<string>> {
	const deletionCandidatePaths = new Set<string>();
	for (const cardFile of cardFiles) {
		if (signal?.aborted) break;
		try {
			const md = await readMarkdown(cardFile);
			if (isDisposableCardMarkdown(md)) {
				deletionCandidatePaths.add(cardFile.path);
			}
		} catch (error) {
			console.error(`Failed to evaluate card note for startup cleanup: ${cardFile.path}`, error);
		}
	}
	brokenLinks.forEach((link) => {
		if (!link.eventFileToDelete) deletionCandidatePaths.delete(link.cardFile.path);
	});
	return deletionCandidatePaths;
}

async function cleanupCardTargets<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	cardFiles: TFileLike[],
	deletionCandidatePaths: ReadonlySet<string>,
	readMarkdown: (file: TFileLike) => Promise<string>,
	signal?: AbortSignal,
): Promise<{
	trashedCardPaths: Set<string>;
	cardNotesDeleted: number;
	cardEventLinksRemoved: number;
}> {
	const trashedCardPaths = new Set<string>();
	let cardNotesDeleted = 0;
	let cardEventLinksRemoved = 0;
	for (const cardFile of cardFiles) {
		if (signal?.aborted) break;
		try {
			if (deletionCandidatePaths.has(cardFile.path)) {
				if (!(await cardMatchesDisposableSnapshot(app, readMarkdown, cardFile))) continue;
				if (signal?.aborted) break;
				await app.fileManager.trashFile(cardFile);
				trashedCardPaths.add(cardFile.path);
				cardNotesDeleted += 1;
				continue;
			}
			if ((await readUnchangedLiveMarkdown(app, readMarkdown, cardFile)) === null) continue;
			if (signal?.aborted) break;
			await removeFrontmatterKey(app, cardFile, TIMELINK_EVENT_KEY);
			cardEventLinksRemoved += 1;
		} catch (error) {
			console.error(`Failed to clean up card note: ${cardFile.path}`, error);
		}
	}
	return { trashedCardPaths, cardNotesDeleted, cardEventLinksRemoved };
}

async function unlinkTrashedCardsFromBoards<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	boardSources: CleanupBoardSource<TFileLike>[],
	linkedCardFilesByBoardPath: ReadonlyMap<string, ReadonlyMap<string, TFileLike>>,
	trashedCardPaths: ReadonlySet<string>,
	signal?: AbortSignal,
): Promise<{ boardsUpdated: number; cardLinksCleared: number }> {
	let boardsUpdated = 0;
	let cardLinksCleared = 0;
	if (signal?.aborted || trashedCardPaths.size === 0) {
		return { boardsUpdated, cardLinksCleared };
	}
	for (const { file, markdown, board } of boardSources) {
		if (signal?.aborted) break;
		const discoveredCardFilesById = linkedCardFilesByBoardPath.get(file.path);
		if (!discoveredCardFilesById) continue;
		const linkedCardFilesById = new Map<string, TFileLike>();
		discoveredCardFilesById.forEach((cardFile, cardId) => {
			if (trashedCardPaths.has(cardFile.path)) {
				linkedCardFilesById.set(cardId, cardFile);
			}
		});
		if (linkedCardFilesById.size === 0) continue;

		const result = unlinkBoardCardLinks(board, linkedCardFilesById, trashedCardPaths);
		if (result.changedCards === 0) continue;
		try {
			if (app.vault.getAbstractFileByPath(file.path) !== file) continue;
			const freshMarkdown = await app.vault.read(file);
			if (app.vault.getAbstractFileByPath(file.path) !== file || freshMarkdown !== markdown) {
				continue;
			}
			if (signal?.aborted) break;
			await app.vault.modify(file, serializeKanbanBoard(result.board, markdown));
			boardsUpdated += 1;
			cardLinksCleared += result.changedCards;
		} catch (error) {
			console.error(`Failed to unlink kanban card links in board: ${file.path}`, error);
		}
	}
	return { boardsUpdated, cardLinksCleared };
}

async function trashBrokenEventNotes<TFileLike extends CleanupFile>(
	app: CleanupApp<TFileLike>,
	brokenEventFiles: TFileLike[],
	readMarkdown: (file: TFileLike) => Promise<string>,
	signal?: AbortSignal,
): Promise<number> {
	let brokenEventsDeleted = 0;
	for (const eventFile of brokenEventFiles) {
		if (signal?.aborted) break;
		try {
			if (!(await eventMatchesDisposableSnapshot(app, readMarkdown, eventFile))) continue;
			if (signal?.aborted) break;
			await app.fileManager.trashFile(eventFile);
			brokenEventsDeleted += 1;
		} catch (error) {
			console.error(`Failed to trash empty event note: ${eventFile.path}`, error);
		}
	}
	return brokenEventsDeleted;
}

export async function cleanupMissingTimelinkEventProperties(
	app: App,
	options: {
		onNotify?: (message: string) => void;
		signal?: AbortSignal;
		metadataCacheResolved?: boolean;
		resolveTimeoutMs?: number;
	} = {},
): Promise<StartupCleanupResult> {
	const cleanupApp: CleanupApp<TFile> = app;
	const signal = options.signal;
	const {
		readMarkdown,
		boardSources,
		linkedCardFilesByBoardPath,
		missingEventTargetCards,
		brokenLinks,
	} = await discoverStartupCleanupCandidates(cleanupApp, {
		signal,
		metadataCacheResolved: options.metadataCacheResolved,
		resolveTimeoutMs: options.resolveTimeoutMs,
	});
	if (signal?.aborted || (brokenLinks.length === 0 && missingEventTargetCards.length === 0)) {
		return { ...EMPTY_STARTUP_CLEANUP_RESULT };
	}

	const brokenEventFiles = uniqueFiles(
		brokenLinks.flatMap((link) => (link.eventFileToDelete ? [link.eventFileToDelete] : [])),
	);
	const cardFiles = uniqueFiles([
		...brokenLinks.map((link) => link.cardFile),
		...missingEventTargetCards.map((target) => target.cardFile),
	]);

	const deletionCandidatePaths = await collectDisposableCardPaths(
		cardFiles,
		brokenLinks,
		readMarkdown,
		signal,
	);
	const { trashedCardPaths, cardNotesDeleted, cardEventLinksRemoved } = await cleanupCardTargets(
		cleanupApp,
		cardFiles,
		deletionCandidatePaths,
		readMarkdown,
		signal,
	);
	// Clean up cards first (re-checking each disposable card snapshot immediately before trashing),
	// then unlink only the trashed card links from unmodified boards.
	const { boardsUpdated, cardLinksCleared } = await unlinkTrashedCardsFromBoards(
		cleanupApp,
		boardSources,
		linkedCardFilesByBoardPath,
		trashedCardPaths,
		signal,
	);
	const brokenEventsDeleted = await trashBrokenEventNotes(
		cleanupApp,
		brokenEventFiles,
		readMarkdown,
		signal,
	);

	const eventPaths = new Set(brokenLinks.map((link) => link.eventPath));
	missingEventTargetCards.forEach((target) => {
		eventPaths.add(normalizeMarkdownEventTargetPath(target.eventPath));
	});

	const summary: StartupCleanupResult = {
		brokenEventLinks: eventPaths.size,
		eventsDeleted: brokenEventsDeleted,
		cardNotesDeleted,
		cardEventLinksRemoved,
		kanbanCardLinksCleared: cardLinksCleared,
		kanbanBoardsUpdated: boardsUpdated,
	};

	if (!signal?.aborted && hasStartupCleanupChanges(summary) && options.onNotify) {
		options.onNotify(
			`Cleaned ${summary.eventsDeleted + summary.cardNotesDeleted} notes and ${summary.cardEventLinksRemoved + summary.kanbanCardLinksCleared} broken links.`,
		);
	}
	return summary;
}

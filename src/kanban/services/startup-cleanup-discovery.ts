import {
	type FrontmatterMetadataApp,
	type FrontmatterMutationApp,
	readFrontmatterString,
	TIMELINK_EVENT_KEY,
} from '../../shared/frontmatter/file-frontmatter';
import { readKanbanBoardFrontmatter } from '../../shared/frontmatter/kanban-frontmatter';
import {
	collectTopLevelFrontmatterKeys,
	extractFrontmatterBody,
	parseFrontmatterValue,
} from '../../shared/frontmatter/markdown-frontmatter';
import { isKanbanCandidateFile } from '../../shared/kanban/board-index';
import { mapWithConcurrency } from '../../shared/utils/map-with-concurrency';
import { extractFirstMarkdownOrWikiLinkPath } from '../../shared/utils/wiki-link';
import {
	isTFileLike,
	normalizeVaultPath,
	type TFileLike,
} from '../../shared/vault/register-vault-refresh';
import type { KanbanBoard } from '../types';
import { isKanbanBoard, parseKanbanBoard } from './board-markdown';
import { resolveLinkedCardFile } from './card-link-resolver';
import { normalizeEventTargetPath } from './startup-cleanup-markdown';
import type { EventRef } from 'obsidian';

const BOARD_SCAN_CONCURRENCY = 16;

export type CleanupFile = TFileLike;

export type CleanupBoardSource<TCleanupFile extends CleanupFile = CleanupFile> = {
	file: TCleanupFile;
	markdown: string;
	board: KanbanBoard;
};

type CleanupEventReference<TCleanupFile extends CleanupFile> = {
	eventPath: string;
	normalizedEventPath: string;
	eventFile: TCleanupFile | null;
};

export type BrokenEventLink<TCleanupFile extends CleanupFile = CleanupFile> = {
	cardFile: TCleanupFile;
	eventPath: string;
	eventFileToDelete: TCleanupFile | null;
};

type MissingEventTargetCard<TCleanupFile extends CleanupFile> = {
	cardFile: TCleanupFile;
	eventPath: string;
};

export type CleanupApp<TCleanupFile extends CleanupFile = CleanupFile> =
	FrontmatterMetadataApp<TCleanupFile> &
		FrontmatterMutationApp<TCleanupFile> & {
			vault: {
				getFiles?: () => TCleanupFile[];
				getMarkdownFiles(): TCleanupFile[];
				getAbstractFileByPath(path: string): unknown;
				cachedRead(file: TCleanupFile): Promise<string>;
				read(file: TCleanupFile): Promise<string>;
				modify(file: TCleanupFile, data: string): Promise<void>;
			};
			metadataCache: FrontmatterMetadataApp<TCleanupFile>['metadataCache'] & {
				initialized?: boolean;
				on?: (name: 'resolved', cb: () => void) => EventRef;
				offref?: (ref: EventRef) => void;
				off?: (name: 'resolved', cb: () => void) => void;
				getFirstLinkpathDest(path: string, sourcePath: string): TCleanupFile | null;
			};
			fileManager: FrontmatterMutationApp<TCleanupFile>['fileManager'] & {
				trashFile(file: TCleanupFile): Promise<void>;
			};
		};

const isCleanupFile = <TCleanupFile extends CleanupFile>(file: unknown): file is TCleanupFile =>
	isTFileLike(file);

export function uniqueFiles<TCleanupFile extends CleanupFile>(
	files: TCleanupFile[],
): TCleanupFile[] {
	const byPath = new Map<string, TCleanupFile>();
	files.forEach((file) => byPath.set(file.path, file));
	return Array.from(byPath.values());
}

function listAllNoteFiles<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
): TCleanupFile[] {
	const files =
		typeof app.vault.getFiles === 'function'
			? app.vault.getFiles().filter(isKanbanCandidateFile)
			: app.vault.getMarkdownFiles();
	return uniqueFiles(files);
}

type WaitForResolvedOptions = {
	signal?: AbortSignal;
	metadataCacheResolved?: boolean;
	resolveTimeoutMs?: number;
};

const isMetadataCacheReady = <TCleanupFile extends CleanupFile>(
	cache: CleanupApp<TCleanupFile>['metadataCache'],
	metadataCacheResolved?: boolean,
): boolean => {
	if (metadataCacheResolved === true || cache.initialized === true) return true;
	if (cache.initialized === false) return false;
	return typeof cache.on !== 'function';
};

async function waitForMetadataCacheResolved<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	options?: WaitForResolvedOptions,
): Promise<boolean> {
	const signal = options?.signal;
	if (signal?.aborted) return false;
	const cache = app.metadataCache;
	if (isMetadataCacheReady(cache, options?.metadataCacheResolved)) return true;
	const subscribeResolved = cache.on;
	if (typeof subscribeResolved !== 'function') return true;
	const timeoutMs = options?.resolveTimeoutMs ?? 2000;
	return await new Promise<boolean>((resolve) => {
		let settled = false;
		let onReturned = false;
		let timeoutId: number | undefined;
		let ref: EventRef | undefined;
		const finish = (ready: boolean) => {
			if (settled) return;
			settled = true;
			signal?.removeEventListener('abort', onAbort);
			if (timeoutId !== undefined && typeof window !== 'undefined') {
				window.clearTimeout(timeoutId);
			}
			if (onReturned) {
				unsubscribe();
			}
			resolve(ready);
		};
		const onResolved = () => finish(true);
		const onAbort = () => finish(false);
		const onTimeout = () => finish(false);
		const unsubscribe = () => {
			if (ref && typeof cache.offref === 'function') {
				cache.offref(ref);
			} else if (typeof cache.off === 'function') {
				cache.off('resolved', onResolved);
			}
		};
		signal?.addEventListener('abort', onAbort, { once: true });
		ref = subscribeResolved.call(cache, 'resolved', onResolved);
		onReturned = true;
		if (settled) {
			unsubscribe();
			return;
		}
		if (typeof window !== 'undefined') {
			timeoutId = window.setTimeout(onTimeout, timeoutMs);
		} else {
			finish(false);
		}
	});
}

function resolveRelativeVaultPath(sourcePath: string, linkPath: string): string | null {
	const slashPath = linkPath.replace(/\\/g, '/');
	if (!slashPath.startsWith('./') && !slashPath.startsWith('../')) {
		return null;
	}
	const baseParts = normalizeVaultPath(sourcePath).split('/').slice(0, -1);
	for (const segment of slashPath.split('/')) {
		if (!segment || segment === '.') continue;
		if (segment === '..') {
			if (baseParts.length === 0) return null;
			baseParts.pop();
			continue;
		}
		baseParts.push(segment);
	}
	return baseParts.length > 0 ? baseParts.join('/') : null;
}

function resolveEventFile<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	cardFile: TCleanupFile,
	eventPath: string,
	allFiles: TCleanupFile[],
	allFilesByPath: ReadonlyMap<string, TCleanupFile>,
): TCleanupFile | null {
	const resolved = app.metadataCache.getFirstLinkpathDest(eventPath, cardFile.path);
	if (isCleanupFile<TCleanupFile>(resolved)) {
		const liveResolved = allFilesByPath.get(resolved.path);
		if (liveResolved) return liveResolved;
	}

	const candidatePath = resolveRelativeVaultPath(cardFile.path, eventPath) ?? eventPath;
	const normalized = normalizeEventTargetPath(candidatePath);
	const byExactPath = allFilesByPath.get(candidatePath) ?? allFilesByPath.get(normalized);
	if (byExactPath) return byExactPath;

	const targetName = eventPath.split('/').pop()?.replace(/\.md$/i, '') ?? '';
	if (!targetName || eventPath.includes('/') || eventPath.includes('\\')) return null;
	const basenameMatches = allFiles.filter((file) => file.basename === targetName);
	return basenameMatches.length === 1 ? (basenameMatches[0] ?? null) : null;
}

function createMarkdownReader<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	preloadedByPath?: ReadonlyMap<string, string>,
) {
	const cache = new Map<string, Promise<string>>();
	preloadedByPath?.forEach((markdown, path) => {
		cache.set(path, Promise.resolve(markdown));
	});
	return (file: TCleanupFile): Promise<string> => {
		let pending = cache.get(file.path);
		if (!pending) {
			pending = app.vault.cachedRead(file);
			cache.set(file.path, pending);
		}
		return pending;
	};
}

async function readEventLinkValueFromMarkdown<TCleanupFile extends CleanupFile>(
	file: TCleanupFile,
	readMarkdown: (f: TCleanupFile) => Promise<string>,
): Promise<string | null> {
	const markdown = await readMarkdown(file);
	const body = extractFrontmatterBody(markdown);
	if (!body) return null;
	return parseFrontmatterValue(body, TIMELINK_EVENT_KEY) ?? null;
}

async function readEventLinkValueFromMarkdownOrCache<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	file: TCleanupFile,
	readMarkdown: (f: TCleanupFile) => Promise<string>,
): Promise<{ value: string; fromCache: boolean } | null> {
	const cached = readFrontmatterString(app, file, TIMELINK_EVENT_KEY);
	if (cached) return { value: cached, fromCache: true };
	const cacheEntry = app.metadataCache.getFileCache(file);
	const hasCachedKeys = cacheEntry?.frontmatter && Object.keys(cacheEntry.frontmatter).length > 0;
	if (hasCachedKeys) return null;

	const fromMarkdown = await readEventLinkValueFromMarkdown(file, readMarkdown);
	return fromMarkdown ? { value: fromMarkdown, fromCache: false } : null;
}

async function eventFileHasNoProperties<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	eventFile: TCleanupFile,
	readMarkdown: (f: TCleanupFile) => Promise<string>,
): Promise<boolean> {
	const cacheEntry = app.metadataCache.getFileCache(eventFile);
	const hasCachedKeys = cacheEntry?.frontmatter && Object.keys(cacheEntry.frontmatter).length > 0;
	if (hasCachedKeys) return false;

	const markdown = await readMarkdown(eventFile);
	const body = extractFrontmatterBody(markdown);
	if (!body) return true;
	return collectTopLevelFrontmatterKeys(body).length === 0;
}

function resolveCardEventReference<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	cardFile: TCleanupFile,
	rawEventValue: string,
	allFiles: TCleanupFile[],
	allFilesByPath: ReadonlyMap<string, TCleanupFile>,
): CleanupEventReference<TCleanupFile> | null {
	const eventPath = extractFirstMarkdownOrWikiLinkPath(rawEventValue);
	if (!eventPath) return null;
	return {
		eventPath,
		normalizedEventPath: normalizeEventTargetPath(eventPath),
		eventFile: resolveEventFile(app, cardFile, eventPath, allFiles, allFilesByPath),
	};
}

export async function discoverStartupCleanupCandidates<TCleanupFile extends CleanupFile>(
	app: CleanupApp<TCleanupFile>,
	options?: WaitForResolvedOptions,
) {
	const signal = options?.signal;
	const cacheReady = await waitForMetadataCacheResolved(app, options);
	if (!cacheReady || signal?.aborted) {
		return {
			readMarkdown: createMarkdownReader(app),
			boardSources: [] as CleanupBoardSource<TCleanupFile>[],
			linkedCardFilesByBoardPath: new Map<string, Map<string, TCleanupFile>>(),
			missingEventTargetCards: [] as MissingEventTargetCard<TCleanupFile>[],
			brokenLinks: [] as BrokenEventLink<TCleanupFile>[],
		};
	}

	const allFiles = listAllNoteFiles(app);
	const allFilesByPath = new Map<string, TCleanupFile>(allFiles.map((file) => [file.path, file]));
	const scannedBoards = await mapWithConcurrency(allFiles, BOARD_SCAN_CONCURRENCY, async (file) => {
		if (signal?.aborted) return null;
		const cache = app.metadataCache.getFileCache(file);
		if (cache && !readKanbanBoardFrontmatter(cache.frontmatter).hasKanban) {
			return null;
		}
		let markdown: string;
		try {
			markdown = await app.vault.cachedRead(file);
		} catch (error) {
			console.error(`Failed to read note during startup cleanup scan: ${file.path}`, error);
			return null;
		}
		if (signal?.aborted || !isKanbanBoard(markdown)) return null;

		const board = parseKanbanBoard(markdown);
		const linkedCardFilesById = new Map<string, TCleanupFile>();
		const referencedCardFiles: TCleanupFile[] = [];
		for (const lane of board.lanes) {
			for (const card of lane.cards) {
				const resolvedCard = resolveLinkedCardFile(app, file.path, card.title);
				if (!isCleanupFile<TCleanupFile>(resolvedCard)) continue;
				const liveCard = allFilesByPath.get(resolvedCard.path) ?? resolvedCard;
				linkedCardFilesById.set(card.id, liveCard);
				referencedCardFiles.push(liveCard);
			}
		}
		return {
			boardSource: { file, markdown, board },
			linkedCardFilesById,
			referencedCardFiles,
		};
	});

	const boardSources: CleanupBoardSource<TCleanupFile>[] = [];
	const linkedCardFilesByBoardPath = new Map<string, Map<string, TCleanupFile>>();
	const candidateCardFiles: TCleanupFile[] = [];
	const preloadedBoardMarkdown = new Map<string, string>();
	for (const entry of scannedBoards) {
		if (!entry) continue;
		boardSources.push(entry.boardSource);
		preloadedBoardMarkdown.set(entry.boardSource.file.path, entry.boardSource.markdown);
		if (entry.linkedCardFilesById.size > 0) {
			linkedCardFilesByBoardPath.set(entry.boardSource.file.path, entry.linkedCardFilesById);
		}
		candidateCardFiles.push(...entry.referencedCardFiles);
	}

	const readMarkdown = createMarkdownReader(app, preloadedBoardMarkdown);
	const missingEventTargetCards: MissingEventTargetCard<TCleanupFile>[] = [];
	const brokenLinks: BrokenEventLink<TCleanupFile>[] = [];

	for (const cardFile of uniqueFiles(candidateCardFiles)) {
		if (signal?.aborted) break;
		try {
			const rawEventEntry = await readEventLinkValueFromMarkdownOrCache(
				app,
				cardFile,
				readMarkdown,
			);
			if (!rawEventEntry) continue;

			let ref = resolveCardEventReference(
				app,
				cardFile,
				rawEventEntry.value,
				allFiles,
				allFilesByPath,
			);
			if (!ref) continue;
			const isBrokenCandidate =
				!ref.eventFile || (await eventFileHasNoProperties(app, ref.eventFile, readMarkdown));
			if (!isBrokenCandidate) continue;

			if (rawEventEntry.fromCache) {
				const markdownEventValue = await readEventLinkValueFromMarkdown(cardFile, readMarkdown);
				if (!markdownEventValue) continue;
				const liveRef = resolveCardEventReference(
					app,
					cardFile,
					markdownEventValue,
					allFiles,
					allFilesByPath,
				);
				if (!liveRef) continue;
				if (
					liveRef.eventFile &&
					!(await eventFileHasNoProperties(app, liveRef.eventFile, readMarkdown))
				) {
					continue;
				}
				ref = liveRef;
			}

			if (!ref.eventFile) {
				missingEventTargetCards.push({ cardFile, eventPath: ref.eventPath });
				continue;
			}

			const eventMarkdown = await readMarkdown(ref.eventFile);
			const isEmptyEvent = !eventMarkdown.trim();
			brokenLinks.push({
				cardFile,
				eventPath: ref.normalizedEventPath,
				eventFileToDelete: isEmptyEvent ? ref.eventFile : null,
			});
		} catch (error) {
			console.error(`Failed to inspect card note during startup cleanup: ${cardFile.path}`, error);
		}
	}

	return {
		readMarkdown,
		boardSources,
		linkedCardFilesByBoardPath,
		missingEventTargetCards,
		brokenLinks,
	};
}

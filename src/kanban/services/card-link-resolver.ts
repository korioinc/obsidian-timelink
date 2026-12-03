import {
	type FrontmatterFileLike,
	type FrontmatterMetadataApp,
	readFrontmatterString,
} from '../../shared/frontmatter/file-frontmatter';
import { normalizeMarkdownNewlines } from '../../shared/frontmatter/markdown-frontmatter';
import {
	extractFirstMarkdownOrWikiLinkPath,
	parseWikiLinkParts,
} from '../../shared/utils/wiki-link';
import { isFileWithPath, isTFileLike } from '../../shared/vault/register-vault-refresh';
import type { KanbanBoard } from '../types';
import { normalizePath, type App, type EventRef, type TAbstractFile, type TFile } from 'obsidian';

type CardTitleParts = {
	titleLine: string;
	rest: string;
};

type CardLookupApp = FrontmatterMetadataApp & {
	metadataCache: {
		getFileCache(file: FrontmatterFileLike): { frontmatter?: Record<string, unknown> } | null;
		getFirstLinkpathDest(path: string, sourcePath: string): unknown;
	};
};

export type CardFileLike = {
	path: string;
};

export type CardRemovalApp = FrontmatterMetadataApp & {
	metadataCache: {
		getFileCache(file: FrontmatterFileLike): { frontmatter?: Record<string, unknown> } | null;
		getFirstLinkpathDest(path: string, sourcePath: string): CardFileLike | null;
	};
	fileManager: {
		trashFile(file: CardFileLike): Promise<void>;
	};
};

export function splitCardTitle(title: string): CardTitleParts {
	const lines = normalizeMarkdownNewlines(title).split('\n');
	const titleLine = lines.shift()?.trim() ?? '';
	const rest = lines.join('\n').trimEnd();
	return { titleLine, rest };
}

export function buildCardTitleWithPrimaryLink(link: string, originalTitle: string): string {
	const { rest } = splitCardTitle(originalTitle);
	const normalizedRest = rest.replace(/^(?:\s*\n)+/, '');
	return normalizedRest ? `${link}\n${normalizedRest}` : link;
}

export function resolveCardDisplayTitle(titleLine: string, fallback: string): string {
	const trimmed = titleLine.trim();
	if (!trimmed.startsWith('[[') || !trimmed.endsWith(']]')) return titleLine;
	const parsed = parseWikiLinkParts(titleLine);
	const alias = parsed?.alias?.trim();
	return alias && alias.length > 0 ? alias : fallback;
}

const isResolvedTFile = (file: unknown): file is TFile => isTFileLike(file);

export function isSameTFileKind(file: unknown, referenceFile: TFile): file is TFile {
	if (!isResolvedTFile(file)) return false;
	return file.constructor === referenceFile.constructor;
}

type CardLinkDestLookupApp = {
	metadataCache: {
		getFirstLinkpathDest(path: string, sourcePath: string): unknown;
	};
};

export function resolveLinkedCardFile(
	app: CardLinkDestLookupApp,
	sourceFilePath: string,
	title: string,
): TFile | null {
	const { titleLine } = splitCardTitle(title);
	if (!titleLine) return null;
	const linkedPath = extractFirstMarkdownOrWikiLinkPath(titleLine);
	if (!linkedPath) return null;
	const linkedFile = app.metadataCache.getFirstLinkpathDest(linkedPath, sourceFilePath);
	return isResolvedTFile(linkedFile) ? linkedFile : null;
}

export function cardFileHasEventLink<TFileLike extends FrontmatterFileLike = FrontmatterFileLike>(
	app: FrontmatterMetadataApp<TFileLike>,
	cardFile: TFileLike,
	cardEventProperty: string,
): boolean {
	return readFrontmatterString(app, cardFile, cardEventProperty) !== null;
}

function resolveLinkedEventDest(
	app: CardLookupApp,
	linkedCardFile: CardFileLike,
	cardEventProperty: string,
): unknown {
	const eventLink = readFrontmatterString(app, linkedCardFile, cardEventProperty);
	if (!eventLink) return null;
	const eventPath = extractFirstMarkdownOrWikiLinkPath(eventLink);
	if (!eventPath) return null;
	return app.metadataCache.getFirstLinkpathDest(eventPath, linkedCardFile.path);
}

export function resolveEventCardBacklinkFromCardTitle(
	app: CardLookupApp,
	sourceFilePath: string,
	title: string,
	cardEventProperty: string,
	eventCardProperty: string,
): string | null {
	const linkedCardFile = resolveLinkedCardFile(app, sourceFilePath, title);
	if (!linkedCardFile) return null;
	const eventFile = resolveLinkedEventDest(app, linkedCardFile, cardEventProperty);
	if (!isResolvedTFile(eventFile)) return null;
	return readFrontmatterString(app, eventFile, eventCardProperty);
}

export function collectLinkedEventFiles(
	app: CardLookupApp,
	board: KanbanBoard,
	sourceFilePath: string,
	cardEventProperty: string,
): Set<TFile> {
	const eventFiles = new Set<TFile>();
	for (const lane of board.lanes) {
		for (const card of lane.cards) {
			const linkedCardFile = resolveLinkedCardFile(app, sourceFilePath, card.title);
			if (!linkedCardFile) continue;
			const eventFile = resolveLinkedEventDest(app, linkedCardFile, cardEventProperty);
			if (isResolvedTFile(eventFile)) {
				eventFiles.add(eventFile);
			}
		}
	}
	return eventFiles;
}

export async function ensureCardTextFile(
	app: App,
	sourceFilePath: string | undefined,
	titleLine: string,
): Promise<TFile> {
	const cleanedTitle = titleLine.replace(/\[\[|\]\]|\[|\]|\(|\)/g, '').trim() || 'New card';
	const sanitizedTitle =
		cleanedTitle
			.replace(/[\\/:*?"<>|#^]/g, '')
			.replace(/\.+$/, '')
			.trim() || 'New card';
	const parent = app.fileManager.getNewFileParent(sourceFilePath ?? '');
	const normalizedParentPath = parent?.path
		? normalizePath(parent.path).replace(/^\/+|\/+$/g, '')
		: '';
	const folderPrefix = normalizedParentPath ? `${normalizedParentPath}/` : '';

	for (let suffix = 0; suffix < 1000; suffix += 1) {
		const candidateName = suffix === 0 ? sanitizedTitle : `${sanitizedTitle} ${suffix}`;
		const candidatePath = `${folderPrefix}${candidateName}.md`;
		if (app.vault.getAbstractFileByPath(candidatePath) === null) {
			return app.vault.create(candidatePath, '');
		}
	}
	throw new Error(`Could not allocate a unique note path for "${sanitizedTitle}".`);
}

export const shouldRefreshCardEventIndicators = (
	filePath: string | null | undefined,
	oldPath: string | null | undefined,
	linkedCardPaths: ReadonlySet<string>,
): boolean => {
	if (filePath && linkedCardPaths.has(filePath)) return true;
	if (oldPath && linkedCardPaths.has(oldPath)) return true;
	return false;
};

export const registerKanbanCardEventIndicatorRefresh = (
	app: App,
	getLinkedCardPaths: () => ReadonlySet<string>,
	onReload: () => void,
): (() => void) => {
	const onChanged = (file: TFile) => {
		if (!shouldRefreshCardEventIndicators(file.path, undefined, getLinkedCardPaths())) return;
		onReload();
	};
	const onDelete = (file: TAbstractFile) => {
		if (!shouldRefreshCardEventIndicators(file.path, undefined, getLinkedCardPaths())) return;
		onReload();
	};
	const onRename = (file: TAbstractFile, oldPath: string) => {
		if (!shouldRefreshCardEventIndicators(file.path, oldPath, getLinkedCardPaths())) return;
		onReload();
	};

	const changedRef = app.metadataCache.on('changed', onChanged) as EventRef | undefined;
	const deleteRef = app.metadataCache.on('deleted', onDelete) as EventRef | undefined;
	const renameRef = app.vault.on('rename', onRename) as EventRef | undefined;

	return () => {
		if (changedRef) app.metadataCache.offref(changedRef);
		if (deleteRef) app.metadataCache.offref(deleteRef);
		if (renameRef) app.vault.offref(renameRef);
	};
};

export function resolveCardRemovalTargets(
	app: CardRemovalApp,
	sourceFilePath: string,
	title: string,
	cardEventProperty: string,
) {
	const linkedCardFile = resolveLinkedCardFile(app, sourceFilePath, title);
	if (!linkedCardFile) {
		return { linkedCardFile: null, linkedEventFile: null };
	}
	const eventFile = resolveLinkedEventDest(app, linkedCardFile, cardEventProperty);
	return {
		linkedCardFile,
		linkedEventFile: isFileWithPath(eventFile) ? eventFile : null,
	};
}

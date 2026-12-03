import {
	readKanbanBoardFrontmatter,
	scanKanbanBoardFrontmatter,
} from '../frontmatter/kanban-frontmatter';
import { mapWithConcurrency } from '../utils/map-with-concurrency';
import {
	isTFileLike,
	normalizeVaultPath,
	registerVaultRefresh,
	type TFileLike,
} from '../vault/register-vault-refresh';
import type { MetadataCache, TAbstractFile, Vault } from 'obsidian';

export const KANBAN_BOARD_MAX_DEPTH = 5;

export type KanbanIndexFile = TFileLike;

export type KanbanIndexApp = {
	vault: {
		getFiles?: () => KanbanIndexFile[];
		getMarkdownFiles(): KanbanIndexFile[];
		cachedRead(file: KanbanIndexFile): Promise<string>;
	};
	metadataCache: {
		getFileCache(file: KanbanIndexFile): { frontmatter?: Record<string, unknown> } | null;
	};
};

export type IndexedKanbanBoard = {
	file: KanbanIndexFile;
	path: string;
	basename: string;
	folderDepth: number;
	mtime: number;
	kanbanColor?: string;
	markdown?: string;
};

export const isKanbanCandidateExtension = (extension: string): boolean => {
	const ext = extension.toLowerCase();
	return ext === 'md' || ext === 'kanban';
};

export const isKanbanCandidateFile = (
	file: Pick<KanbanIndexFile, 'path' | 'extension'>,
): boolean => {
	if (typeof file.extension === 'string') {
		return isKanbanCandidateExtension(file.extension);
	}
	const lowerPath = file.path.toLowerCase();
	return lowerPath.endsWith('.md') || lowerPath.endsWith('.kanban');
};

const getParentPathFromPath = (path: string | null | undefined): string => {
	if (!path?.trim()) return '';
	const normalized = normalizeVaultPath(path);
	const slashIndex = normalized.lastIndexOf('/');
	if (slashIndex === -1) return '';
	return normalized.slice(0, slashIndex);
};

const getFolderPath = (file: {
	path?: string;
	parent?: { path?: string | null } | null;
}): string => {
	if (file.parent?.path) {
		return normalizeVaultPath(file.parent.path);
	}
	return getParentPathFromPath(file.path);
};

export const getFolderDepth = (folderPath: string): number => {
	if (!folderPath.trim()) return 0;
	return folderPath.split('/').filter(Boolean).length;
};

export const isPathWithinDepth = (path: string | null | undefined, maxDepth: number): boolean => {
	if (!path?.trim()) return false;
	return getFolderDepth(getParentPathFromPath(path)) <= maxDepth;
};

export const isAbstractFileWithinDepth = (
	file: {
		path: string;
		basename?: unknown;
		parent?: { path?: string | null } | null;
		children?: unknown;
	},
	maxDepth: number,
): boolean => {
	if (isTFileLike(file)) {
		return getFolderDepth(getFolderPath(file)) <= maxDepth;
	}
	return getFolderDepth(file.path) <= maxDepth;
};

const hasCachedKanbanEntry = (
	app: Pick<KanbanIndexApp, 'metadataCache'>,
	file: KanbanIndexFile,
): boolean => app.metadataCache.getFileCache(file) !== null;

const isCachedKanbanBoardFile = (
	app: Pick<KanbanIndexApp, 'metadataCache'>,
	file: unknown,
	maxDepth = KANBAN_BOARD_MAX_DEPTH,
): boolean => {
	if (!isTFileLike(file) || !isKanbanCandidateFile(file)) return false;
	if (!isAbstractFileWithinDepth(file, maxDepth)) return false;
	const cache = app.metadataCache.getFileCache(file);
	return readKanbanBoardFrontmatter(cache?.frontmatter).hasKanban;
};

const enumerateKanbanCandidateFiles = (
	vault: Pick<KanbanIndexApp['vault'], 'getFiles' | 'getMarkdownFiles'>,
): KanbanIndexFile[] => {
	const files = typeof vault.getFiles === 'function' ? vault.getFiles() : vault.getMarkdownFiles();
	return files.filter((file) => isKanbanCandidateFile(file));
};

export const collectKanbanBoardEntries = async (
	app: KanbanIndexApp,
	maxDepth = KANBAN_BOARD_MAX_DEPTH,
	options: { readConcurrency?: number } = {},
): Promise<IndexedKanbanBoard[]> => {
	const candidates = enumerateKanbanCandidateFiles(app.vault).filter((file) =>
		isAbstractFileWithinDepth(file, maxDepth),
	);

	const resolved = await mapWithConcurrency(
		candidates,
		options.readConcurrency ?? 16,
		async (file): Promise<IndexedKanbanBoard | null> => {
			const cache = app.metadataCache.getFileCache(file);
			let kanbanInfo = cache ? readKanbanBoardFrontmatter(cache.frontmatter) : null;
			let markdown: string | undefined;

			if (!kanbanInfo) {
				try {
					markdown = await app.vault.cachedRead(file);
					kanbanInfo = scanKanbanBoardFrontmatter(markdown);
				} catch (error) {
					console.warn(`Skipping unreadable kanban candidate: ${file.path}`, error);
					return null;
				}
			}

			if (!kanbanInfo.hasKanban) return null;

			const folderPath = getFolderPath(file);
			return {
				file,
				path: file.path,
				basename: file.basename,
				folderDepth: getFolderDepth(folderPath),
				mtime: file.stat?.mtime ?? 0,
				kanbanColor: kanbanInfo.kanbanColor,
				markdown,
			};
		},
	);

	return resolved.filter((entry): entry is IndexedKanbanBoard => entry !== null);
};

export type KanbanBoardRefreshFileEvent = 'create' | 'modify' | 'delete' | 'rename' | 'metadata';

type ShouldRefreshKanbanBoardIndexParams = {
	app: Pick<KanbanIndexApp, 'metadataCache'>;
	file: TAbstractFile;
	event?: KanbanBoardRefreshFileEvent;
	oldPath?: string;
	maxDepth: number;
	trackedPaths: ReadonlySet<string>;
	extraShouldRefresh?: (context: {
		file: KanbanIndexFile;
		event?: KanbanBoardRefreshFileEvent;
		oldPath?: string;
	}) => boolean;
};

/** Evaluates whether a vault/metadata event affects the discovered Kanban board index. */
export const shouldRefreshKanbanBoardIndex = ({
	app,
	file,
	event,
	oldPath,
	maxDepth,
	trackedPaths,
	extraShouldRefresh,
}: ShouldRefreshKanbanBoardIndexParams): boolean => {
	if (trackedPaths.has(file.path) || (oldPath ? trackedPaths.has(oldPath) : false)) {
		return true;
	}
	if (!isTFileLike(file)) {
		return (
			getFolderDepth(file.path) <= maxDepth ||
			(oldPath ? getFolderDepth(oldPath) <= maxDepth : false)
		);
	}
	if (extraShouldRefresh?.({ file, event, oldPath })) return true;
	if (!isKanbanCandidateFile(file)) return false;

	if (isCachedKanbanBoardFile(app, file, maxDepth)) return true;
	if (isAbstractFileWithinDepth(file, maxDepth) && !hasCachedKanbanEntry(app, file)) {
		return true;
	}
	if (oldPath && isPathWithinDepth(oldPath, maxDepth)) return true;
	return false;
};

type RegisterKanbanBoardRefreshParams = {
	app: {
		vault: Vault;
		metadataCache: MetadataCache;
	};
	shouldRefresh: (event: {
		file: TAbstractFile;
		event: KanbanBoardRefreshFileEvent;
		oldPath?: string;
	}) => boolean;
	onReload: () => void;
};

export const registerKanbanBoardRefresh = ({
	app,
	shouldRefresh,
	onReload,
}: RegisterKanbanBoardRefreshParams): (() => void) =>
	registerVaultRefresh({
		vault: app.vault,
		metadataCache: app.metadataCache,
		shouldRefresh: (refreshEvent) => {
			if (refreshEvent.event === 'resolved') return true;
			return shouldRefresh(refreshEvent);
		},
		onReload,
	});

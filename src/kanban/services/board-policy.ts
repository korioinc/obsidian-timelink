import { readKanbanBoardFrontmatter } from '../../shared/frontmatter/kanban-frontmatter';
import { isKanbanCandidateExtension } from '../../shared/kanban/board-index';
import { isKanbanBoard } from './board-markdown';

type KanbanBoardCreationResolution = {
	kind: 'create';
	title: string;
	path: string;
};

type KanbanFileCache = {
	frontmatter?: Record<string, unknown>;
} | null;

type KanbanOpenDecision = 'allow' | 'deny' | 'inspect';

const normalizeBoardTitle = (title: string): string => {
	const normalized = title.trim();
	if (!normalized) {
		throw new Error('Please enter a board name.');
	}
	if (
		normalized === '.' ||
		normalized === '..' ||
		/[\\/:"*?<>|#^[\]]/.test(normalized) ||
		/\.$/.test(normalized)
	) {
		throw new Error('Board names contain unsupported characters or trailing dots.');
	}
	return normalized;
};

const normalizeFolderPath = (folderPath: string | undefined): string => {
	const rawPath = folderPath?.trim();
	if (!rawPath) return '';
	const slashPath = rawPath.replace(/\\/g, '/');
	if (/^\/+$/u.test(slashPath)) return '';
	if (slashPath.startsWith('/')) {
		throw new Error('The board folder must be inside the vault.');
	}
	const segments = slashPath.split('/').filter(Boolean);
	if (segments.some((segment) => segment === '.' || segment === '..')) {
		throw new Error('The board folder must be inside the vault.');
	}
	return segments.join('/');
};

export const resolveKanbanBoardCreation = <T>(
	title: string,
	folderPath: string | undefined,
	findExisting: (path: string) => T | null,
): KanbanBoardCreationResolution => {
	const safeTitle = normalizeBoardTitle(title);
	const filename = `${safeTitle}.md`;
	const basePath = normalizeFolderPath(folderPath);
	const path = basePath ? `${basePath}/${filename}` : filename;
	if (findExisting(path) !== null) {
		throw new Error(`A file already exists at "${path}".`);
	}
	return { kind: 'create', title: safeTitle, path };
};

export const readCachedKanbanMarker = (cache: KanbanFileCache): boolean | null => {
	if (!cache) return null;
	return readKanbanBoardFrontmatter(cache.frontmatter).hasKanban;
};

export const resolveKanbanOpenDecision = (
	extension: string,
	cachedMarker: boolean | null,
): KanbanOpenDecision => {
	if (!isKanbanCandidateExtension(extension)) return 'deny';
	if (cachedMarker === true) return 'allow';
	if (cachedMarker === false) return 'deny';
	return 'inspect';
};

export const canOfferOpenActiveKanbanBoard = (decision: KanbanOpenDecision): boolean => {
	return decision === 'allow' || decision === 'inspect';
};

export const inspectKanbanBoardFile = async (
	extension: string,
	cachedMarker: boolean | null,
	readMarkdown: () => Promise<string>,
): Promise<boolean> => {
	if (!isKanbanCandidateExtension(extension)) return false;
	if (cachedMarker !== null) return cachedMarker;
	return isKanbanBoard(await readMarkdown());
};

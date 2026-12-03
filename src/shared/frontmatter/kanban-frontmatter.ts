import { normalizeHexColor } from '../utils/normalize-hex-color';
import { extractFrontmatterBody, parseFrontmatterValue } from './markdown-frontmatter';

export const KANBAN_FRONTMATTER_KEY = 'kanban-plugin';
export const KANBAN_FRONTMATTER_VALUE = 'board';
export const KANBAN_BOARD_COLOR_KEY = 'kanban-color';

type KanbanBoardFrontmatterInfo = {
	hasKanban: boolean;
	kanbanColor?: string;
};

export const readKanbanBoardFrontmatter = (
	frontmatter: Record<string, unknown> | undefined | null,
): KanbanBoardFrontmatterInfo => {
	if (!frontmatter || typeof frontmatter !== 'object') {
		return { hasKanban: false };
	}
	const marker = frontmatter[KANBAN_FRONTMATTER_KEY];
	const hasKanban = typeof marker === 'string' && marker.trim() === KANBAN_FRONTMATTER_VALUE;
	let kanbanColor: string | undefined;
	for (const [key, value] of Object.entries(frontmatter)) {
		if (key.toLowerCase() !== KANBAN_BOARD_COLOR_KEY) continue;
		if (typeof value !== 'string') continue;
		const normalized = normalizeHexColor(value);
		if (normalized) {
			kanbanColor = normalized;
			break;
		}
	}
	return { hasKanban, kanbanColor };
};

export const hasKanbanBoardFrontmatter = (frontmatterBody: string): boolean =>
	parseFrontmatterValue(frontmatterBody, KANBAN_FRONTMATTER_KEY) === KANBAN_FRONTMATTER_VALUE;

export const readKanbanBoardColorFromFrontmatter = (
	frontmatterBody: string,
): string | undefined => {
	const value = parseFrontmatterValue(frontmatterBody, KANBAN_BOARD_COLOR_KEY, {
		caseInsensitive: true,
	});
	return value ? (normalizeHexColor(value) ?? undefined) : undefined;
};

export const scanKanbanBoardFrontmatter = (markdown: string): KanbanBoardFrontmatterInfo => {
	const frontmatterBody = extractFrontmatterBody(markdown);
	if (!frontmatterBody) {
		return { hasKanban: false };
	}
	return {
		hasKanban: hasKanbanBoardFrontmatter(frontmatterBody),
		kanbanColor: readKanbanBoardColorFromFrontmatter(frontmatterBody),
	};
};

export const readKanbanBoardColorFromMarkdown = (markdown: string): string | undefined =>
	scanKanbanBoardFrontmatter(markdown).kanbanColor;

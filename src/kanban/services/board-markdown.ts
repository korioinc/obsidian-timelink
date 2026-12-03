import type {
	FrontmatterFileLike,
	FrontmatterMetadataApp,
} from '../../shared/frontmatter/file-frontmatter';
import {
	KANBAN_BOARD_COLOR_KEY,
	KANBAN_FRONTMATTER_KEY,
	KANBAN_FRONTMATTER_VALUE,
	readKanbanBoardColorFromMarkdown,
	scanKanbanBoardFrontmatter,
} from '../../shared/frontmatter/kanban-frontmatter';
import {
	extractFrontmatterMatch,
	normalizeMarkdownNewlines,
} from '../../shared/frontmatter/markdown-frontmatter';
import {
	advanceCodeFenceState,
	findKanbanSettingsFooterBlock,
	KANBAN_CARD_CONTINUATION_PATTERN,
	KANBAN_CARD_LINE_PATTERN,
	KANBAN_LANE_HEADING_PATTERN,
} from '../../shared/kanban/board-markdown-scan';
import { DEFAULT_LANES } from '../constants';
import type { KanbanBoard, KanbanCard, KanbanLane } from '../types';
import {
	normalizeBoardSettings,
	parseBoardSettingsFooterWithExtras,
	resolveBoardColor,
	serializeBoardSettingsFooter,
} from './board-settings';

type ParsedKanbanDocument = {
	frontmatterPrefix: string;
	introLines: string[];
	trailingLinesAfterFooter: string[];
	preservedFooterKeys: Record<string, unknown>;
	board: KanbanBoard;
};

const BLOCK_ID_SUFFIX_PATTERN = /\s+\^([a-zA-Z0-9_-]+)$/;

export function isKanbanBoard(markdown: string): boolean {
	return scanKanbanBoardFrontmatter(markdown).hasKanban;
}

function buildParsedCard(
	rawLines: string[],
	checked: boolean,
	laneIndex: number,
	cardIndex: number,
): KanbanCard | null {
	const trimmedLines = [...rawLines];
	while (trimmedLines.length > 1 && !(trimmedLines[trimmedLines.length - 1] ?? '').trim()) {
		trimmedLines.pop();
	}
	if (trimmedLines.length === 0) return null;

	const lastIndex = trimmedLines.length - 1;
	const lastLine = trimmedLines[lastIndex] ?? '';
	const blockMatch = BLOCK_ID_SUFFIX_PATTERN.exec(lastLine);
	const blockId = blockMatch?.[1]?.trim() || undefined;
	if (blockMatch) {
		trimmedLines[lastIndex] = lastLine.slice(0, blockMatch.index).trimEnd();
	}

	const title = trimmedLines.join('\n').trim();
	if (!title) return null;

	return {
		id: `card-${laneIndex}-${cardIndex}`,
		title,
		...(blockId ? { blockId } : {}),
		...(checked ? { checked: true } : {}),
	};
}

function trimEdgeBlankLines(lines: string[]): string[] {
	let start = 0;
	let end = lines.length;
	while (start < end && !(lines[start] ?? '').trim()) start += 1;
	while (end > start && !(lines[end - 1] ?? '').trim()) end -= 1;
	return lines.slice(start, end);
}

function parseKanbanDocument(markdown: string): ParsedKanbanDocument {
	const normalized = normalizeMarkdownNewlines(markdown);
	const frontmatterMatch = extractFrontmatterMatch(normalized);
	const frontmatterPrefix = frontmatterMatch ? normalized.slice(0, frontmatterMatch.endOffset) : '';
	const bodyText = frontmatterMatch ? normalized.slice(frontmatterMatch.endOffset) : normalized;
	const rawBodyLines = bodyText.split('\n');
	const footerBlock = findKanbanSettingsFooterBlock(rawBodyLines);
	const bodyWithoutFooter = footerBlock
		? rawBodyLines.slice(0, footerBlock.startIndex)
		: rawBodyLines;
	const trailingLinesAfterFooter = footerBlock
		? trimEdgeBlankLines(rawBodyLines.slice(footerBlock.endIndex + 1))
		: [];

	const introLines: string[] = [];
	const lanes: KanbanLane[] = [];

	let currentLane: KanbanLane | null = null;
	let currentAfterLines: string[] = [];
	let currentCard: { lines: string[]; checked: boolean } | null = null;
	let activeFence: { markerChar: string; length: number } | null = null;

	const flushCard = () => {
		if (!currentCard || !currentLane) {
			currentCard = null;
			return;
		}
		const card = buildParsedCard(
			currentCard.lines,
			currentCard.checked,
			lanes.length - 1,
			currentLane.cards.length,
		);
		if (card) {
			currentLane.cards.push(card);
		}
		currentCard = null;
	};

	const flushLane = () => {
		flushCard();
		if (!currentLane) return;
		const trimmedAfter = trimEdgeBlankLines(currentAfterLines);
		if (trimmedAfter.length > 0) {
			currentLane.afterLines = trimmedAfter;
		}
		currentAfterLines = [];
		currentLane = null;
	};

	for (let i = 0; i < bodyWithoutFooter.length; i += 1) {
		const line = bodyWithoutFooter[i] ?? '';
		if (currentCard) {
			const continuationMatch = KANBAN_CARD_CONTINUATION_PATTERN.exec(line);
			if (continuationMatch) {
				currentCard.lines.push(continuationMatch[1] ?? '');
				continue;
			}
			if (!line.trim()) {
				const nextLine = bodyWithoutFooter[i + 1] ?? '';
				if (KANBAN_CARD_CONTINUATION_PATTERN.test(nextLine)) {
					currentCard.lines.push('');
					continue;
				}
			}
			flushCard();
		}

		const fenceStep = advanceCodeFenceState(line, activeFence);
		if (fenceStep.matchedFence) {
			activeFence = fenceStep.activeFence;
			if (currentLane) {
				currentAfterLines.push(line);
			} else {
				introLines.push(line);
			}
			continue;
		}

		if (!activeFence) {
			const laneMatch = KANBAN_LANE_HEADING_PATTERN.exec(line);
			if (laneMatch?.[1]) {
				flushLane();
				const nextLane: KanbanLane = {
					id: `lane-${lanes.length}`,
					title: laneMatch[1].trim(),
					cards: [],
				};
				lanes.push(nextLane);
				currentLane = nextLane;
				continue;
			}
		}

		if (!currentLane) {
			introLines.push(line);
			continue;
		}

		if (!activeFence) {
			const cardMatch = KANBAN_CARD_LINE_PATTERN.exec(line);
			if (cardMatch) {
				flushCard();
				currentCard = {
					checked: (cardMatch[1] ?? ' ').toLowerCase() === 'x',
					lines: [cardMatch[2] ?? ''],
				};
				continue;
			}
		}

		currentAfterLines.push(line);
	}

	flushLane();

	const { settings: footerSettings, preservedFooterKeys } = parseBoardSettingsFooterWithExtras(
		footerBlock?.json ?? null,
	);
	const boardColor = readKanbanBoardColorFromMarkdown(normalized);
	const settings = normalizeBoardSettings({
		...footerSettings,
		...(boardColor ? { [KANBAN_BOARD_COLOR_KEY]: boardColor } : {}),
	});

	return {
		frontmatterPrefix,
		introLines: trimEdgeBlankLines(introLines),
		trailingLinesAfterFooter,
		preservedFooterKeys,
		board: { lanes, settings },
	};
}

export function parseKanbanBoard(markdown: string): KanbanBoard {
	return parseKanbanDocument(markdown).board;
}

function serializeCardLines(card: KanbanCard): string[] {
	const marker = card.checked ? 'x' : ' ';
	const textLines = normalizeMarkdownNewlines(card.title).split('\n');
	const blockSuffix = card.blockId ? ` ^${card.blockId}` : '';
	if (textLines.length <= 1) {
		return [`- [${marker}] ${textLines[0] ?? ''}${blockSuffix}`];
	}
	const output = [`- [${marker}] ${textLines[0] ?? ''}`];
	for (let i = 1; i < textLines.length; i += 1) {
		const line = textLines[i] ?? '';
		const suffix = i === textLines.length - 1 ? blockSuffix : '';
		output.push(`\t${line}${suffix}`);
	}
	return output;
}

export function serializeKanbanBoard(board: KanbanBoard, existingMarkdown?: string): string {
	const existing = existingMarkdown ? parseKanbanDocument(existingMarkdown) : null;
	const frontmatter = existing?.frontmatterPrefix
		? existing.frontmatterPrefix
		: ['---', `${KANBAN_FRONTMATTER_KEY}: ${KANBAN_FRONTMATTER_VALUE}`, '---', '', ''].join('\n');

	const sections: string[] = [];
	if (existing && existing.introLines.length > 0) {
		sections.push(existing.introLines.join('\n'));
	}

	board.lanes.forEach((lane) => {
		const laneLines: string[] = [`## ${lane.title}`];
		if (lane.cards.length > 0) {
			laneLines.push('');
			lane.cards.forEach((card) => {
				laneLines.push(...serializeCardLines(card));
			});
		}
		if (lane.afterLines && lane.afterLines.length > 0) {
			laneLines.push('', ...lane.afterLines);
		}
		sections.push(laneLines.join('\n'));
	});

	let content = `${frontmatter.replace(/\n*$/, '\n\n')}${sections.join('\n\n')}`.trimEnd();
	const footer = serializeBoardSettingsFooter(board.settings, existing?.preservedFooterKeys);
	if (footer) {
		content += footer;
	}
	if (existing && existing.trailingLinesAfterFooter.length > 0) {
		content += `\n\n${existing.trailingLinesAfterFooter.join('\n')}`;
	}
	return `${content.trimEnd()}\n`;
}

export function buildKanbanBoardMarkdown(): string {
	const frontmatter = [
		'---',
		`${KANBAN_FRONTMATTER_KEY}: ${KANBAN_FRONTMATTER_VALUE}`,
		'---',
		'',
	].join('\n');
	const body = DEFAULT_LANES.map((lane) =>
		[`## ${lane}`, '', '- [ ] Sample card', ''].join('\n'),
	).join('\n');
	return `${frontmatter}\n${body}`.trimEnd() + '\n';
}

export const parseBoardStateFromViewData = ({
	app,
	file,
	data,
}: {
	app: FrontmatterMetadataApp;
	file: FrontmatterFileLike | null | undefined;
	data: string;
}): KanbanBoard | null => {
	if (!isKanbanBoard(data)) return null;
	const parsedBoard = parseKanbanBoard(data);
	const boardColor = resolveBoardColor(app, file, data);
	return {
		...parsedBoard,
		settings: normalizeBoardSettings({
			...parsedBoard.settings,
			[KANBAN_BOARD_COLOR_KEY]: boardColor,
		}),
	};
};

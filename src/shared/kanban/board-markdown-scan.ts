import {
	extractFrontmatterMatch,
	normalizeMarkdownNewlines,
} from '../frontmatter/markdown-frontmatter';

export const KANBAN_SETTINGS_FOOTER_HEADER = '%% kanban:settings';
export const KANBAN_SETTINGS_FOOTER_END = '%%';
const CODE_FENCE_LINE_PATTERN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
export const KANBAN_LANE_HEADING_PATTERN = /^##\s+(.+)$/;
export const KANBAN_CARD_LINE_PATTERN = /^[-*+]\s+\[([ xX])\]\s*(.*)$/;
export const KANBAN_CARD_CONTINUATION_PATTERN = /^(?:\t| {2,})(.*)$/;

const OPENING_FENCE_PATTERN = /^```(?:json)?\s*$/i;
const CLOSING_FENCE_PATTERN = /^```\s*$/;
const INDENTED_NON_TOPLEVEL_PATTERN = /^(?:\t| {4,})/;

const isTopLevelFooterMarker = (line: string, test: (trimmed: string) => boolean): boolean =>
	!INDENTED_NON_TOPLEVEL_PATTERN.test(line) && test(line.trim());

type SettingsFooterBlock = {
	json: string;
	startIndex: number;
	endIndex: number;
};

type CodeFenceState = {
	markerChar: string;
	length: number;
};

export function advanceCodeFenceState(
	line: string,
	activeFence: CodeFenceState | null,
): {
	matchedFence: boolean;
	activeFence: CodeFenceState | null;
} {
	const fenceMatch = CODE_FENCE_LINE_PATTERN.exec(line);
	if (!fenceMatch?.[1]) {
		return { matchedFence: false, activeFence };
	}
	const token = fenceMatch[1];
	const rest = fenceMatch[2] ?? '';
	const markerChar = token[0] ?? '`';
	if (!activeFence) {
		if (markerChar === '`' && rest.includes('`')) {
			return { matchedFence: false, activeFence: null };
		}
		return {
			matchedFence: true,
			activeFence: { markerChar, length: token.length },
		};
	}
	if (
		activeFence.markerChar === markerChar &&
		token.length >= activeFence.length &&
		rest.trim().length === 0
	) {
		return {
			matchedFence: true,
			activeFence: null,
		};
	}
	return {
		matchedFence: false,
		activeFence,
	};
}

type KanbanLineStepResult =
	| { kind: 'skip' }
	| { kind: 'lane' }
	| { kind: 'card'; title: string }
	| { kind: 'other' };

function createKanbanLineScanner() {
	let activeFence: CodeFenceState | null = null;
	let inLane = false;
	let inCard = false;

	return (line: string, nextLine: string): KanbanLineStepResult => {
		if (inCard && !activeFence) {
			if (KANBAN_CARD_CONTINUATION_PATTERN.test(line)) {
				return { kind: 'skip' };
			}
			if (!line.trim() && KANBAN_CARD_CONTINUATION_PATTERN.test(nextLine)) {
				return { kind: 'skip' };
			}
			inCard = false;
		}

		const fenceStep = advanceCodeFenceState(line, activeFence);
		if (fenceStep.matchedFence) {
			activeFence = fenceStep.activeFence;
			return { kind: 'skip' };
		}
		if (activeFence) {
			return { kind: 'skip' };
		}
		if (KANBAN_LANE_HEADING_PATTERN.test(line)) {
			inLane = true;
			return { kind: 'lane' };
		}
		if (inLane) {
			const cardMatch = KANBAN_CARD_LINE_PATTERN.exec(line);
			if (cardMatch) {
				inCard = true;
				return { kind: 'card', title: cardMatch[2]?.trim() ?? '' };
			}
		}
		return { kind: 'other' };
	};
}

/** Finds the Obsidian Kanban settings footer outside fenced code blocks, indented blocks, and cards. */
export function findKanbanSettingsFooterBlock(lines: string[]): SettingsFooterBlock | null {
	const stepLine = createKanbanLineScanner();
	for (let startIndex = 0; startIndex < lines.length; startIndex += 1) {
		const line = lines[startIndex] ?? '';
		if (stepLine(line, lines[startIndex + 1] ?? '').kind !== 'other') {
			continue;
		}
		if (!isTopLevelFooterMarker(line, (trimmed) => trimmed === KANBAN_SETTINGS_FOOTER_HEADER)) {
			continue;
		}

		let openFenceIndex = startIndex + 1;
		while (openFenceIndex < lines.length && !(lines[openFenceIndex] ?? '').trim()) {
			openFenceIndex += 1;
		}
		const openFenceLine = lines[openFenceIndex] ?? '';
		if (
			openFenceIndex >= lines.length ||
			!isTopLevelFooterMarker(openFenceLine, (trimmed) => OPENING_FENCE_PATTERN.test(trimmed))
		) {
			continue;
		}

		let closeFenceIndex = openFenceIndex + 1;
		const jsonLines: string[] = [];
		while (
			closeFenceIndex < lines.length &&
			!isTopLevelFooterMarker(lines[closeFenceIndex] ?? '', (trimmed) =>
				CLOSING_FENCE_PATTERN.test(trimmed),
			)
		) {
			jsonLines.push(lines[closeFenceIndex] ?? '');
			closeFenceIndex += 1;
		}
		if (closeFenceIndex >= lines.length) {
			continue;
		}

		let endIndex = closeFenceIndex + 1;
		while (endIndex < lines.length && !(lines[endIndex] ?? '').trim()) {
			endIndex += 1;
		}
		const endLine = lines[endIndex] ?? '';
		if (
			endIndex >= lines.length ||
			!isTopLevelFooterMarker(endLine, (trimmed) => trimmed === KANBAN_SETTINGS_FOOTER_END)
		) {
			continue;
		}

		return {
			json: jsonLines.join('\n').trim(),
			startIndex,
			endIndex,
		};
	}
	return null;
}

/** Extracts first-line card titles from Kanban lanes while ignoring code fences and settings footer. */
export function extractKanbanCardFirstLines(markdown: string): string[] {
	const normalized = normalizeMarkdownNewlines(markdown);
	const fmMatch = extractFrontmatterMatch(normalized);
	const body = fmMatch ? normalized.slice(fmMatch.endOffset) : normalized;
	const rawLines = body.split('\n');
	const footerBlock = findKanbanSettingsFooterBlock(rawLines);
	const bodyLines = footerBlock ? rawLines.slice(0, footerBlock.startIndex) : rawLines;

	const cardTitles: string[] = [];
	const stepLine = createKanbanLineScanner();

	for (let i = 0; i < bodyLines.length; i += 1) {
		const step = stepLine(bodyLines[i] ?? '', bodyLines[i + 1] ?? '');
		if (step.kind === 'card' && step.title) {
			cardTitles.push(step.title);
		}
	}

	return cardTitles;
}

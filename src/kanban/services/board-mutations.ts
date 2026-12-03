import { TIMELINK_EVENT_KEY } from '../../shared/frontmatter/file-frontmatter';
import { KANBAN_BOARD_COLOR_KEY } from '../../shared/frontmatter/kanban-frontmatter';
import { normalizeMarkdownNewlines } from '../../shared/frontmatter/markdown-frontmatter';
import { mapWithConcurrency } from '../../shared/utils/map-with-concurrency';
import { normalizeHexColor } from '../../shared/utils/normalize-hex-color';
import { isFileWithPath } from '../../shared/vault/register-vault-refresh';
import type { KanbanBoard, KanbanCard, KanbanLane } from '../types';
import type { CrossBoardCardMovePayload } from '../utils/card-dnd';
import { isKanbanBoard, parseKanbanBoard, serializeKanbanBoard } from './board-markdown';
import { persistBoardMutation, removeCard, type BoardMutation } from './board-operations';
import { normalizeBoardSettings, updateFrontmatterColor } from './board-settings';
import type { CardActionCalendar } from './card-actions';
import { collectLinkedEventFiles } from './card-link-resolver';
import type { App, TFile } from 'obsidian';

const LINKED_EVENT_COLOR_UPDATE_CONCURRENCY = 8;

export type CrossBoardSourceCardRef = Pick<
	CrossBoardCardMovePayload,
	'sourceBoardPath' | 'cardId' | 'fromLaneTitle' | 'fromIndex' | 'title' | 'blockId' | 'checked'
>;

export type KanbanViewServiceContext = {
	app: App;
	getFile: () => TFile | null;
	getBoard: () => KanbanBoard | null;
	setBoard: (board: KanbanBoard | null) => void;
	persist: () => Promise<void>;
	syncDataFrontmatterColor?: (file: TFile) => Promise<void> | void;
	render: () => void;
	syncHeaderButtons: () => void;
	getCardTitle: (cardId: string) => string | null;
	calendar: CardActionCalendar | null;
	getTodayDateKey: () => string;
	applyBoardMutation: (mutate: BoardMutation) => Promise<boolean>;
	removeCardFromSourceBoard: (target: CrossBoardSourceCardRef) => Promise<boolean>;
	cardActionLocks?: Set<string>;
	notice: (message: string) => void;
};

export type KanbanViewBoardServiceContext = Pick<
	KanbanViewServiceContext,
	| 'app'
	| 'getFile'
	| 'getBoard'
	| 'setBoard'
	| 'persist'
	| 'syncDataFrontmatterColor'
	| 'render'
	| 'syncHeaderButtons'
	| 'notice'
>;

export type KanbanViewCardActionsServiceContext = Pick<
	KanbanViewServiceContext,
	| 'app'
	| 'getBoard'
	| 'getFile'
	| 'getCardTitle'
	| 'calendar'
	| 'getTodayDateKey'
	| 'applyBoardMutation'
	| 'cardActionLocks'
	| 'notice'
>;

export type KanbanViewCrossBoardServiceContext = Pick<
	KanbanViewServiceContext,
	'getBoard' | 'getFile' | 'applyBoardMutation' | 'removeCardFromSourceBoard' | 'notice'
>;

export const applyBoardMutation = async (
	context: KanbanViewBoardServiceContext,
	mutate: BoardMutation,
	expectedFilePath?: string,
): Promise<boolean> => {
	const targetFile = context.getFile();
	if (!targetFile) return false;
	if (expectedFilePath !== undefined && targetFile.path !== expectedFilePath) return false;
	const targetFilePath = targetFile.path;
	let updated: boolean;
	try {
		updated = await persistBoardMutation(
			{
				...context,
				canRollback: () => context.getFile()?.path === targetFilePath,
			},
			(board) => {
				if (context.getFile()?.path !== targetFilePath) return board;
				return mutate(board);
			},
		);
	} catch (error) {
		if (context.getFile()?.path === targetFilePath) {
			context.render();
		}
		throw error;
	}
	if (!updated || context.getFile()?.path !== targetFilePath) return false;
	context.render();
	return true;
};

export const updateBoardSettings = async (
	context: KanbanViewBoardServiceContext,
	partial: KanbanBoard['settings'],
	expectedFilePath?: string,
): Promise<void> => {
	const targetFile = context.getFile();
	if (expectedFilePath !== undefined) {
		if (!targetFile || targetFile.path !== expectedFilePath) return;
	} else if (!targetFile) {
		throw new Error('Cannot update kanban board settings without a file.');
	}
	if (!targetFile) return;
	const targetFilePath = targetFile.path;
	const updated = await persistBoardMutation(
		{
			...context,
			canRollback: () => context.getFile()?.path === targetFilePath,
		},
		(board) => {
			if (context.getFile()?.path !== targetFilePath) return board;
			const next = { ...board.settings, ...partial };
			Object.keys(next).forEach((key) => {
				const typedKey = key as keyof KanbanBoard['settings'];
				if (next[typedKey] === undefined) {
					delete next[typedKey];
				}
			});
			return { ...board, settings: normalizeBoardSettings(next) };
		},
	);
	if (!updated || context.getFile()?.path !== targetFilePath) return;
	context.syncHeaderButtons();
	context.render();
};

const bulkUpdateLinkedEventColors = async (
	context: KanbanViewBoardServiceContext,
	color: string | undefined,
): Promise<void> => {
	const board = context.getBoard();
	const file = context.getFile();
	if (!board || !file) return;
	const eventFiles = collectLinkedEventFiles(context.app, board, file.path, TIMELINK_EVENT_KEY);

	const normalized = normalizeHexColor(color) ?? undefined;
	const results = await mapWithConcurrency(
		Array.from(eventFiles),
		LINKED_EVENT_COLOR_UPDATE_CONCURRENCY,
		async (eventFile) => {
			try {
				await updateFrontmatterColor(context.app, eventFile, 'color', normalized);
				return true;
			} catch (error) {
				console.error(`Failed to update linked event color: ${eventFile.path}`, error);
				return false;
			}
		},
	);
	const updatedCount = results.filter(Boolean).length;
	const failedCount = results.length - updatedCount;
	if (updatedCount > 0) {
		context.notice(`Updated ${updatedCount} linked event${updatedCount === 1 ? '' : 's'}.`);
	}
	if (failedCount > 0) {
		context.notice(`Failed to update ${failedCount} linked event${failedCount === 1 ? '' : 's'}.`);
	}
};

export const applyBoardColorChange = async (
	context: KanbanViewBoardServiceContext,
	color: string | undefined,
	expectedFilePath?: string,
): Promise<void> => {
	const file = context.getFile();
	if (expectedFilePath !== undefined) {
		if (!file || file.path !== expectedFilePath) return;
	} else if (!file) {
		context.notice('Kanban board file not found.');
		return;
	}
	if (!file) return;
	const targetFilePath = file.path;
	const normalized = normalizeHexColor(color) ?? undefined;
	try {
		await updateFrontmatterColor(context.app, file, KANBAN_BOARD_COLOR_KEY, normalized);
	} catch (error) {
		console.error('Failed to update board color', error);
		context.notice('Failed to update board color.');
		return;
	}

	if (context.getFile()?.path !== targetFilePath) return;
	await context.syncDataFrontmatterColor?.(file);
	if (context.getFile()?.path !== targetFilePath) return;

	const board = context.getBoard();
	if (board) {
		context.setBoard({
			...board,
			settings: normalizeBoardSettings({
				...board.settings,
				[KANBAN_BOARD_COLOR_KEY]: normalized,
			}),
		});
	}
	context.syncHeaderButtons();
	context.render();
	await bulkUpdateLinkedEventColors(context, normalized);
};

type BoardCardEntry = { lane: KanbanLane; card: KanbanCard; index: number };

const collectBoardCardEntries = (board: KanbanBoard): BoardCardEntry[] => {
	const entries: BoardCardEntry[] = [];
	for (const lane of board.lanes) {
		lane.cards.forEach((card, index) => {
			entries.push({ lane, card, index });
		});
	}
	return entries;
};

const pickClosestIndexMatch = (
	matches: BoardCardEntry[],
	fromIndex: number,
): BoardCardEntry | null => {
	if (matches.length === 0) return null;
	const exact = matches.filter((entry) => entry.index === fromIndex);
	if (exact.length === 1) return exact[0] ?? null;
	const first = matches[0];
	if (!first) return null;
	let best = first;
	let bestDistance = Math.abs(best.index - fromIndex);
	let tied = false;
	for (let i = 1; i < matches.length; i += 1) {
		const candidate = matches[i];
		if (!candidate) continue;
		const distance = Math.abs(candidate.index - fromIndex);
		if (distance < bestDistance) {
			best = candidate;
			bestDistance = distance;
			tied = false;
		} else if (distance === bestDistance) {
			tied = true;
		}
	}
	return tied ? null : best;
};

const resolveCrossBoardTargetCardId = (
	board: KanbanBoard,
	target: CrossBoardSourceCardRef,
): string | null => {
	const entries = collectBoardCardEntries(board);
	const expectedTitle = normalizeMarkdownNewlines(target.title).trim();
	const expectedChecked = Boolean(target.checked);
	const matchesContent = (card: KanbanCard): boolean =>
		normalizeMarkdownNewlines(card.title).trim() === expectedTitle &&
		Boolean(card.checked) === expectedChecked;

	if (target.blockId) {
		const blockMatches = entries.filter((entry) => entry.card.blockId === target.blockId);
		if (blockMatches.length === 1) {
			return blockMatches[0]?.card.id ?? null;
		}
		if (blockMatches.length === 0) {
			return null;
		}
		const contentMatches = blockMatches.filter((entry) => matchesContent(entry.card));
		if (contentMatches.length === 1) {
			return contentMatches[0]?.card.id ?? null;
		}
		if (contentMatches.length > 1 && target.fromLaneTitle !== undefined) {
			const laneMatches = contentMatches.filter(
				(entry) => entry.lane.title === target.fromLaneTitle,
			);
			return pickClosestIndexMatch(laneMatches, target.fromIndex)?.card.id ?? null;
		}
		return null;
	}

	const idMatch = entries.find((entry) => entry.card.id === target.cardId);
	if (
		idMatch &&
		matchesContent(idMatch.card) &&
		(target.fromLaneTitle === undefined || idMatch.lane.title === target.fromLaneTitle)
	) {
		return idMatch.card.id;
	}

	if (target.fromLaneTitle !== undefined) {
		const laneMatches = entries.filter(
			(entry) => entry.lane.title === target.fromLaneTitle && matchesContent(entry.card),
		);
		if (laneMatches.length === 1) {
			return laneMatches[0]?.card.id ?? null;
		}
		if (laneMatches.length > 1) {
			return pickClosestIndexMatch(laneMatches, target.fromIndex)?.card.id ?? null;
		}
	}

	const boardContentMatches = entries.filter((entry) => matchesContent(entry.card));
	if (boardContentMatches.length === 1) {
		return boardContentMatches[0]?.card.id ?? null;
	}
	return null;
};

export const removeCardForExternalMove = async (
	context: KanbanViewBoardServiceContext,
	target: CrossBoardSourceCardRef,
): Promise<boolean> => {
	if (context.getFile()?.path !== target.sourceBoardPath) return false;
	const board = context.getBoard();
	if (!board) return false;
	const resolvedCardId = resolveCrossBoardTargetCardId(board, target);
	if (!resolvedCardId) return false;
	return applyBoardMutation(
		context,
		(nextBoard) => removeCard(nextBoard, resolvedCardId),
		target.sourceBoardPath,
	);
};

interface RemoveCardVaultApp {
	vault: {
		getAbstractFileByPath(path: string): unknown;
		read(file: { path: string }): Promise<string>;
		modify(file: { path: string }, data: string): Promise<void>;
	};
}

export async function removeCardFromBoardFile(
	app: RemoveCardVaultApp,
	target: CrossBoardSourceCardRef,
): Promise<boolean> {
	const abstract = app.vault.getAbstractFileByPath(target.sourceBoardPath);
	if (!isFileWithPath(abstract)) return false;
	const sourceFile = abstract;
	const markdown = await app.vault.read(sourceFile);
	if (!isKanbanBoard(markdown)) return false;
	const sourceBoard = parseKanbanBoard(markdown);
	const resolvedCardId = resolveCrossBoardTargetCardId(sourceBoard, target);
	if (!resolvedCardId) return false;
	const nextBoard = removeCard(sourceBoard, resolvedCardId);
	const serialized = serializeKanbanBoard(nextBoard, markdown);
	await app.vault.modify(sourceFile, serialized);
	return true;
}

import { normalizeMarkdownNewlines } from '../../shared/frontmatter/markdown-frontmatter';
import type { KanbanBoard, KanbanCard, KanbanLane } from '../types';

export type BoardMutation = (board: KanbanBoard) => KanbanBoard;

type BoardMutationPersistenceContext = {
	getBoard: () => KanbanBoard | null;
	setBoard: (board: KanbanBoard | null) => void;
	persist: () => Promise<void>;
	canRollback?: () => boolean;
};

type ResolvedCardLinkState = {
	path: string;
	hasEvent: boolean;
} | null;

let nextSequenceId = 0;
const nextUniqueId = (prefix: string): string => {
	nextSequenceId += 1;
	return `${prefix}-${Date.now()}-${nextSequenceId}`;
};

export function moveCard(
	board: KanbanBoard,
	cardId: string,
	toLaneId: string,
	toIndex: number,
): KanbanBoard {
	if (!board.lanes.some((lane) => lane.id === toLaneId)) return board;

	let movingCard: KanbanCard | null = null;
	const lanes = board.lanes.map((lane) => {
		const cards = lane.cards.filter((card) => {
			if (card.id === cardId) {
				movingCard = card;
				return false;
			}
			return true;
		});
		return { ...lane, cards };
	});

	if (!movingCard) return board;
	const cardToMove = movingCard;

	return {
		lanes: lanes.map((lane) => {
			if (lane.id !== toLaneId) return lane;
			const nextCards = [...lane.cards];
			nextCards.splice(Math.max(0, Math.min(toIndex, nextCards.length)), 0, cardToMove);
			return { ...lane, cards: nextCards };
		}),
		settings: board.settings,
	};
}

export function addLane(board: KanbanBoard, title: string): KanbanBoard {
	const trimmed = title.trim();
	if (!trimmed) return board;
	const nextLane: KanbanLane = {
		id: nextUniqueId('lane'),
		title: trimmed,
		cards: [],
	};
	return { lanes: [...board.lanes, nextLane], settings: board.settings };
}

export function updateLaneTitle(board: KanbanBoard, laneId: string, title: string): KanbanBoard {
	const trimmed = title.trim();
	if (!trimmed) return board;
	if (!board.lanes.some((lane) => lane.id === laneId)) return board;
	return {
		lanes: board.lanes.map((lane) => (lane.id === laneId ? { ...lane, title: trimmed } : lane)),
		settings: board.settings,
	};
}

export function removeLane(board: KanbanBoard, laneId: string): KanbanBoard {
	if (!board.lanes.some((lane) => lane.id === laneId)) return board;
	return { lanes: board.lanes.filter((lane) => lane.id !== laneId), settings: board.settings };
}

export function insertCardAt(
	board: KanbanBoard,
	laneId: string,
	index: number,
	card: Pick<KanbanCard, 'title' | 'blockId' | 'checked'>,
): KanbanBoard {
	const normalizedTitle = normalizeMarkdownNewlines(card.title).trim();
	if (!normalizedTitle) return board;
	if (!board.lanes.some((lane) => lane.id === laneId)) return board;
	const normalizedBlockId = card.blockId?.trim() || undefined;
	return {
		lanes: board.lanes.map((lane) => {
			if (lane.id !== laneId) return lane;
			const nextCards = [...lane.cards];
			const nextCard: KanbanCard = {
				id: nextUniqueId('card'),
				title: normalizedTitle,
				...(normalizedBlockId ? { blockId: normalizedBlockId } : {}),
				...(card.checked ? { checked: true } : {}),
			};
			const clampedIndex = Math.max(0, Math.min(index, nextCards.length));
			nextCards.splice(clampedIndex, 0, nextCard);
			return { ...lane, cards: nextCards };
		}),
		settings: board.settings,
	};
}

export function addCard(board: KanbanBoard, laneId: string, title: string): KanbanBoard {
	return insertCardAt(board, laneId, Infinity, { title });
}

export function removeCard(board: KanbanBoard, cardId: string): KanbanBoard {
	if (!hasCard(board, cardId)) return board;
	return {
		lanes: board.lanes.map((lane) => ({
			...lane,
			cards: lane.cards.filter((card) => card.id !== cardId),
		})),
		settings: board.settings,
	};
}

export function updateCardTitle(board: KanbanBoard, cardId: string, title: string): KanbanBoard {
	const trimmed = normalizeMarkdownNewlines(title).trim();
	if (!trimmed) return board;
	if (!hasCard(board, cardId)) return board;
	return {
		lanes: board.lanes.map((lane) => ({
			...lane,
			cards: lane.cards.map((card) =>
				card.id === cardId ? { ...card, title: trimmed, blockId: card.blockId } : card,
			),
		})),
		settings: board.settings,
	};
}

export function updateCardBlockId(
	board: KanbanBoard,
	cardId: string,
	blockId: string,
): KanbanBoard {
	const trimmed = blockId.trim();
	if (!trimmed) return board;
	if (!hasCard(board, cardId)) return board;
	return {
		lanes: board.lanes.map((lane) => ({
			...lane,
			cards: lane.cards.map((card) => (card.id === cardId ? { ...card, blockId: trimmed } : card)),
		})),
		settings: board.settings,
	};
}

export function reorderLanesByOrder(board: KanbanBoard, order: string[]): KanbanBoard {
	const laneMap = new Map(board.lanes.map((lane) => [lane.id, lane]));
	const seen = new Set<string>();
	const nextLanes: KanbanLane[] = [];
	for (const id of order) {
		if (seen.has(id)) continue;
		seen.add(id);
		const lane = laneMap.get(id);
		if (lane) nextLanes.push(lane);
	}
	const missingLanes = board.lanes.filter((lane) => !seen.has(lane.id));
	return { lanes: [...nextLanes, ...missingLanes], settings: board.settings };
}

export function generateBlockId(): string {
	const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
	let next = '';
	for (let i = 0; i < 6; i += 1) {
		next += alphabet[Math.floor(Math.random() * alphabet.length)];
	}
	return next;
}

export function findCardById(board: KanbanBoard, cardId: string): KanbanCard | null {
	for (const lane of board.lanes) {
		const card = lane.cards.find((item) => item.id === cardId);
		if (card) return card;
	}
	return null;
}

export function findCardBlockId(board: KanbanBoard, cardId: string): string | null {
	return findCardById(board, cardId)?.blockId ?? null;
}

export function hasCard(board: KanbanBoard, cardId: string): boolean {
	return findCardById(board, cardId) !== null;
}

export function buildCardDerivedState(
	board: KanbanBoard | null,
	resolveLinkState: (title: string) => ResolvedCardLinkState,
): {
	titleById: Map<string, string>;
	hasEventById: Map<string, boolean>;
	linkedPaths: Set<string>;
} {
	const titleById = new Map<string, string>();
	const hasEventById = new Map<string, boolean>();
	const linkedPaths = new Set<string>();

	if (!board) return { titleById, hasEventById, linkedPaths };

	for (const lane of board.lanes) {
		for (const card of lane.cards) {
			titleById.set(card.id, card.title);
			const linkState = resolveLinkState(card.title);
			hasEventById.set(card.id, linkState?.hasEvent ?? false);
			if (linkState) linkedPaths.add(linkState.path);
		}
	}

	return { titleById, hasEventById, linkedPaths };
}

export const persistBoardMutation = async (
	context: BoardMutationPersistenceContext,
	mutate: BoardMutation,
): Promise<boolean> => {
	const board = context.getBoard();
	if (!board) return false;
	const nextBoard = mutate(board);
	if (nextBoard === board) return false;
	context.setBoard(nextBoard);
	try {
		await context.persist();
	} catch (error) {
		if (context.canRollback ? context.canRollback() : true) {
			context.setBoard(board);
		}
		throw error;
	}
	return true;
};

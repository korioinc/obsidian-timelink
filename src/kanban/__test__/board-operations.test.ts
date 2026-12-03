import {
	addCard,
	addLane,
	generateBlockId,
	insertCardAt,
	moveCard,
	removeCard,
	removeLane,
	reorderLanesByOrder,
	updateCardBlockId,
	updateCardTitle,
	updateLaneTitle,
} from '../services/board-operations.ts';
import type { KanbanBoard } from '../types.ts';
import { assert, test } from 'vitest';

function createBoard(): KanbanBoard {
	return {
		settings: {},
		lanes: [
			{
				id: 'lane-a',
				title: 'Todo',
				cards: [
					{ id: 'card-1', title: 'First' },
					{ id: 'card-2', title: 'Second' },
				],
			},
			{
				id: 'lane-b',
				title: 'Done',
				cards: [],
			},
		],
	};
}

void test('insertCardAt clamps index and inserts normalized title', () => {
	const board = createBoard();
	const next = insertCardAt(board, 'lane-b', 999, { title: '  New card\r\nline2  ' });
	assert.strictEqual(next.lanes[1]?.cards.length, 1);
	assert.strictEqual(next.lanes[1]?.cards[0]?.title, 'New card\nline2');
});

void test('moveCard relocates card across lanes at clamped index', () => {
	const board = createBoard();
	const next = moveCard(board, 'card-2', 'lane-b', 999);
	assert.deepEqual(
		next.lanes[0]?.cards.map((card) => card.id),
		['card-1'],
	);
	assert.deepEqual(
		next.lanes[1]?.cards.map((card) => card.id),
		['card-2'],
	);
});

void test('moveCard preserves the board when the target lane does not exist', () => {
	const board = createBoard();

	const next = moveCard(board, 'card-2', 'missing-lane', 0);

	assert.deepEqual(next, board);
});

void test('lane and card operations preserve behavior for add/update/remove', () => {
	const board = createBoard();
	const addedLane = addLane(board, 'In review');
	assert.strictEqual(addedLane.lanes.length, 3);

	const updatedLane = updateLaneTitle(addedLane, 'lane-a', 'Todo updated');
	assert.strictEqual(updatedLane.lanes[0]?.title, 'Todo updated');

	const addedCard = addCard(updatedLane, 'lane-b', 'Newly done');
	assert.strictEqual(addedCard.lanes[1]?.cards.length, 1);

	const updatedCard = updateCardTitle(
		addedCard,
		addedCard.lanes[1]?.cards[0]?.id ?? '',
		' Edited ',
	);
	assert.strictEqual(updatedCard.lanes[1]?.cards[0]?.title, 'Edited');

	const removedCard = removeCard(updatedCard, addedCard.lanes[1]?.cards[0]?.id ?? '');
	assert.strictEqual(removedCard.lanes[1]?.cards.length, 0);

	const removedLane = removeLane(removedCard, 'lane-b');
	assert.strictEqual(removedLane.lanes.length, 2);
});

void test('reorderLanesByOrder preserves unspecified lanes at the end', () => {
	const reordered = reorderLanesByOrder(createBoard(), ['lane-b']);
	assert.deepEqual(
		reordered.lanes.map((lane) => lane.id),
		['lane-b', 'lane-a'],
	);
});

void test('generateBlockId returns 6 lowercase alphanumeric characters', () => {
	const blockId = generateBlockId();
	assert.match(blockId, /^[a-z0-9]{6}$/);
});

void test('addLane and addCard ignore empty or whitespace-only titles', () => {
	const board = createBoard();
	assert.strictEqual(addLane(board, '   \n\t  '), board);
	assert.strictEqual(addCard(board, 'lane-a', '  \r\n  '), board);
});

void test('addCard normalizes CRLF and trims whitespace', () => {
	const board = createBoard();
	const next = addCard(board, 'lane-b', '  Line 1\r\nLine 2  ');
	assert.strictEqual(next.lanes[1]?.cards.length, 1);
	assert.strictEqual(next.lanes[1]?.cards[0]?.title, 'Line 1\nLine 2');
});

void test('lane and card mutations return exact same board reference when target ID is missing', () => {
	const board = createBoard();

	assert.strictEqual(insertCardAt(board, 'missing-lane', 0, { title: 'Task' }), board);
	assert.strictEqual(updateLaneTitle(board, 'missing-lane', 'Renamed'), board);
	assert.strictEqual(removeLane(board, 'missing-lane'), board);
	assert.strictEqual(updateCardTitle(board, 'missing-card', 'Renamed'), board);
	assert.strictEqual(updateCardBlockId(board, 'missing-card', 'abc123'), board);
	assert.strictEqual(removeCard(board, 'missing-card'), board);
	assert.strictEqual(moveCard(board, 'missing-card', 'lane-b', 0), board);
});

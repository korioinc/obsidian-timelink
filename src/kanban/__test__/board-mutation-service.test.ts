import { SerialTaskQueue } from '../../shared/utils/serial-task-queue.ts';
import { removeCardFromBoardFile } from '../services/board-mutations.ts';
import { persistBoardMutation } from '../services/board-operations.ts';
import type { KanbanBoard } from '../types.ts';
import { assert, expect, test, vi } from 'vitest';

const createBoard = (title: string): KanbanBoard => ({
	settings: {},
	lanes: [{ id: 'lane-1', title, cards: [] }],
});

void test('persistBoardMutation keeps the next board after persistence succeeds', async () => {
	const previous = createBoard('Before');
	const next = createBoard('After');
	let board: KanbanBoard | null = previous;
	const persistedBoards: Array<KanbanBoard | null> = [];

	const applied = await persistBoardMutation(
		{
			getBoard: () => board,
			setBoard: (value) => {
				board = value;
			},
			persist: () => {
				persistedBoards.push(board);
				return Promise.resolve();
			},
		},
		() => next,
	);

	assert.strictEqual(applied, true);
	assert.strictEqual(board, next);
	assert.deepEqual(persistedBoards, [next]);
});

void test('persistBoardMutation restores the previous board when persistence fails', async () => {
	const previous = createBoard('Before');
	const next = createBoard('After');
	let board: KanbanBoard | null = previous;

	await expect(
		persistBoardMutation(
			{
				getBoard: () => board,
				setBoard: (value) => {
					board = value;
				},
				persist: () => Promise.reject(new Error('persist failed')),
			},
			() => next,
		),
	).rejects.toThrow('persist failed');

	assert.strictEqual(board, previous);
});

void test('the serial queue prevents a late failure from rolling back a newer mutation', async () => {
	const initial = createBoard('Initial');
	let board: KanbanBoard | null = initial;
	let rejectFirstSave: (error: Error) => void = () => undefined;
	let persistCalls = 0;
	const context = {
		getBoard: () => board,
		setBoard: (value: KanbanBoard | null) => {
			board = value;
		},
		persist: () => {
			persistCalls += 1;
			if (persistCalls === 1) {
				return new Promise<void>((_resolve, reject) => {
					rejectFirstSave = reject;
				});
			}
			return Promise.resolve();
		},
	};
	const queue = new SerialTaskQueue();
	const first = queue.run(() => persistBoardMutation(context, () => createBoard('First')));
	const second = queue.run(() => persistBoardMutation(context, () => createBoard('Second')));

	await vi.waitFor(() => assert.strictEqual(board?.lanes[0]?.title, 'First'));
	assert.strictEqual(persistCalls, 1);
	rejectFirstSave(new Error('first save failed'));
	await expect(first).rejects.toThrow('first save failed');
	await expect(second).resolves.toBe(true);

	assert.strictEqual(persistCalls, 2);
	assert.strictEqual(board?.lanes[0]?.title, 'Second');
});

void test('persistBoardMutation skips rollback when canRollback returns false', async () => {
	const previous = createBoard('Before');
	const next = createBoard('After');
	let board: KanbanBoard | null = previous;

	await expect(
		persistBoardMutation(
			{
				getBoard: () => board,
				setBoard: (value) => {
					board = value;
				},
				canRollback: () => false,
				persist: () => Promise.reject(new Error('persist failed')),
			},
			() => next,
		),
	).rejects.toThrow('persist failed');

	assert.strictEqual(board, next);
});

const createMockSourceVaultApp = (initialMarkdown: string) => {
	const file = { path: 'Boards/Source.md' };
	let markdown = initialMarkdown;
	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => (path === file.path ? file : null),
			read: () => Promise.resolve(markdown),
			modify: (_target: { path: string }, next: string) => {
				markdown = next;
				return Promise.resolve();
			},
		},
	};
	return { app, getMarkdown: () => markdown };
};

void test('removeCardFromBoardFile does not delete wrong card when stale positional cardId shifted', async () => {
	const source = createMockSourceVaultApp(
		[
			'---',
			'kanban-plugin: board',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] Card B',
			'- [ ] Card C',
			'',
		].join('\n'),
	);

	// Stale in-memory positional id `card-0-1` now points to Card C on disk, while Card B is what moved.
	const removed = await removeCardFromBoardFile(source.app, {
		sourceBoardPath: 'Boards/Source.md',
		cardId: 'card-0-1',
		fromLaneTitle: 'Todo',
		fromIndex: 1,
		title: 'Card B',
	});

	assert.strictEqual(removed, true);
	assert.notInclude(source.getMarkdown(), 'Card B');
	assert.include(source.getMarkdown(), '- [ ] Card C');
});

void test('removeCardFromBoardFile removes newly created timestamp-id card and distinguishes checked state', async () => {
	const source = createMockSourceVaultApp(
		[
			'---',
			'kanban-plugin: board',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] Same Title',
			'- [x] Same Title',
			'',
		].join('\n'),
	);

	const removed = await removeCardFromBoardFile(source.app, {
		sourceBoardPath: 'Boards/Source.md',
		cardId: 'card-1700000000000-7',
		fromLaneTitle: 'Todo',
		fromIndex: 1,
		title: 'Same Title',
		checked: true,
	});

	assert.strictEqual(removed, true);
	assert.include(source.getMarkdown(), '- [ ] Same Title');
	assert.notInclude(source.getMarkdown(), '- [x] Same Title');
});

void test('removeCardFromBoardFile respects blockId and returns false if target disappeared', async () => {
	const source = createMockSourceVaultApp(
		['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Different Card', ''].join(
			'\n',
		),
	);

	const missingBlockRemoved = await removeCardFromBoardFile(source.app, {
		sourceBoardPath: 'Boards/Source.md',
		cardId: 'card-0-0',
		fromLaneTitle: 'Todo',
		fromIndex: 0,
		title: 'Different Card',
		blockId: 'gone99',
	});
	assert.strictEqual(missingBlockRemoved, false);
	assert.include(source.getMarkdown(), '- [ ] Different Card');

	const mismatchRemoved = await removeCardFromBoardFile(source.app, {
		sourceBoardPath: 'Boards/Source.md',
		cardId: 'card-0-0',
		fromLaneTitle: 'Todo',
		fromIndex: 0,
		title: 'Expected Missing Card',
	});
	assert.strictEqual(mismatchRemoved, false);
	assert.include(source.getMarkdown(), '- [ ] Different Card');
});

import { extractKanbanCardFirstLines } from '../../shared/kanban/board-markdown-scan.ts';
import {
	isKanbanBoard,
	parseKanbanBoard,
	serializeKanbanBoard,
} from '../services/board-markdown.ts';
import { removeLane, reorderLanesByOrder } from '../services/board-operations.ts';
import { assert, test } from 'vitest';

void test('isKanbanBoard detects kanban frontmatter key with flexible spacing', () => {
	const markdown = ['---', 'kanban-plugin : "board"', '---', '', '## Todo'].join('\n');
	assert.strictEqual(isKanbanBoard(markdown), true);
});

void test('isKanbanBoard rejects non-board values when key exists', () => {
	const markdown = ['---', 'kanban-plugin: true', '---', '', '## Todo'].join('\n');
	assert.strictEqual(isKanbanBoard(markdown), false);
});

void test('isKanbanBoard returns false when key is absent', () => {
	const markdown = ['---', 'title: note', '---', '', '# Note'].join('\n');
	assert.strictEqual(isKanbanBoard(markdown), false);
});

void test('serializeKanbanBoard preserves markdown that is not owned by board lanes', () => {
	const markdown =
		[
			'---',
			'kanban-plugin: board',
			'custom-property: keep-me',
			'---',
			'',
			'# Board context',
			'Keep this introduction.',
			'',
			'## Todo',
			'',
			'- [ ] First card',
			'',
			'Keep this note between lanes.',
			'',
			'## Done',
			'',
			'- [ ] Finished card',
			'',
			'Keep this appendix.',
		].join('\n') + '\n';
	const board = parseKanbanBoard(markdown);
	const firstCard = board.lanes[0]?.cards[0];
	assert.ok(firstCard);
	firstCard.title = 'Updated card';

	const serialized = serializeKanbanBoard(board, markdown);

	assert.include(serialized, 'custom-property: keep-me');
	assert.include(serialized, '# Board context\nKeep this introduction.');
	assert.include(serialized, 'Keep this note between lanes.');
	assert.include(serialized, 'Keep this appendix.');
	assert.include(serialized, '- [ ] Updated card');
	assert.isBelow(serialized.indexOf('Keep this introduction.'), serialized.indexOf('## Todo'));
	assert.isBelow(
		serialized.indexOf('- [ ] Updated card'),
		serialized.indexOf('Keep this note between lanes.'),
	);
	assert.isBelow(
		serialized.indexOf('Keep this note between lanes.'),
		serialized.indexOf('## Done'),
	);
	assert.isBelow(
		serialized.indexOf('- [ ] Finished card'),
		serialized.indexOf('Keep this appendix.'),
	);
});

void test('parseKanbanBoard and serializeKanbanBoard handle CRLF/BOM, YAML fences, and checkbox state', () => {
	const markdown = [
		'\uFEFF---',
		'kanban-plugin: board',
		'note: |',
		'  ---',
		'---',
		'',
		'Intro note',
		'',
		'## Todo',
		'',
		'- [x] Completed task',
		'- [ ] Open task',
	].join('\r\n');

	const parsed = parseKanbanBoard(markdown);
	assert.strictEqual(parsed.lanes.length, 1);
	assert.strictEqual(parsed.lanes[0]?.cards[0]?.checked, true);
	assert.notStrictEqual(parsed.lanes[0]?.cards[1]?.checked, true);

	const serialized = serializeKanbanBoard(parsed, markdown);
	assert.match(serialized, /- \[x\] Completed task/);
	assert.match(serialized, /- \[ \] Open task/);
	assert.match(serialized, /Intro note/);
});

void test('serializeKanbanBoard keeps each lane trailing markdown attached on reorder, duplicate titles, and deletion', () => {
	const markdown =
		[
			'---',
			'kanban-plugin: board',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] First task',
			'',
			'Notes for first Todo lane',
			'',
			'## Done',
			'',
			'- [ ] Done task',
			'',
			'Notes for Done lane',
			'',
			'## Todo',
			'',
			'- [ ] Second Todo task',
			'',
			'Notes for second Todo lane',
		].join('\n') + '\n';

	const parsed = parseKanbanBoard(markdown);
	const reordered = reorderLanesByOrder(parsed, ['lane-2', 'lane-1', 'lane-0']);
	const savedFirst = serializeKanbanBoard(reordered, markdown);

	const secondCard = reordered.lanes[1]?.cards[0];
	assert.ok(secondCard);
	secondCard.title = 'Done task updated';
	const savedSecond = serializeKanbanBoard(reordered, savedFirst);

	const doneHeading = savedSecond.indexOf('## Done');
	const secondTodoCard = savedSecond.indexOf('- [ ] Second Todo task');
	const secondTodoNote = savedSecond.indexOf('Notes for second Todo lane');
	const doneCard = savedSecond.indexOf('- [ ] Done task updated');
	const doneNote = savedSecond.indexOf('Notes for Done lane');
	const firstTodoCard = savedSecond.indexOf('- [ ] First task');
	const firstTodoNote = savedSecond.indexOf('Notes for first Todo lane');

	assert.isBelow(secondTodoCard, secondTodoNote);
	assert.isBelow(secondTodoNote, doneHeading);
	assert.isBelow(doneHeading, doneCard);
	assert.isBelow(doneCard, doneNote);
	assert.isBelow(doneNote, firstTodoCard);
	assert.isBelow(firstTodoCard, firstTodoNote);
	assert.strictEqual(savedSecond.split('Notes for first Todo lane').length - 1, 1);

	const afterDelete = removeLane(parseKanbanBoard(savedSecond), 'lane-1');
	const savedAfterDelete = serializeKanbanBoard(afterDelete, savedSecond);
	assert.notInclude(savedAfterDelete, 'Notes for Done lane');
	assert.include(savedAfterDelete, 'Notes for second Todo lane');
	assert.include(savedAfterDelete, 'Notes for first Todo lane');
});

void test('parseKanbanBoard preserves multiline cards with indented code fences and blockIds', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Multiline code card',
		'\t```ts',
		'\tconst x = 1;',
		'\t``` ^code123',
		'- [ ] Card after fence',
		'',
	].join('\n');

	const parsed = parseKanbanBoard(markdown);
	assert.strictEqual(parsed.lanes[0]?.cards.length, 2);
	assert.strictEqual(parsed.lanes[0]?.cards[0]?.blockId, 'code123');
	assert.strictEqual(
		parsed.lanes[0]?.cards[0]?.title,
		'Multiline code card\n```ts\nconst x = 1;\n```',
	);
	assert.strictEqual(parsed.lanes[0]?.afterLines, undefined);
	assert.strictEqual(serializeKanbanBoard(parsed, markdown), markdown);
	assert.deepEqual(extractKanbanCardFirstLines(markdown), [
		'Multiline code card',
		'Card after fence',
	]);
});

void test('parseKanbanBoard handles inline triple backticks and CommonMark closing fence rules', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'```inline``` still visible below',
		'',
		'- [ ] Visible card',
		'',
		'````markdown',
		'```ts',
		'- [ ] Fake card in nested fence',
		'````not-a-close',
		'## Fake lane',
		'````',
		'',
		'## Done',
		'',
		'- [x] Real done card',
		'',
	].join('\n');

	const parsed = parseKanbanBoard(markdown);
	assert.deepEqual(
		parsed.lanes.map((lane) => ({
			title: lane.title,
			cards: lane.cards.map((card) => card.title),
		})),
		[
			{ title: 'Todo', cards: ['Visible card'] },
			{ title: 'Done', cards: ['Real done card'] },
		],
	);
});

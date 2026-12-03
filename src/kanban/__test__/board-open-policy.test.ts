import {
	canOfferOpenActiveKanbanBoard,
	inspectKanbanBoardFile,
	readCachedKanbanMarker,
	resolveKanbanOpenDecision,
} from '../services/board-policy.ts';
import { assert, test } from 'vitest';

void test('open action is allowed only for the exact cached board marker', () => {
	assert.strictEqual(
		resolveKanbanOpenDecision(
			'md',
			readCachedKanbanMarker({ frontmatter: { 'kanban-plugin': 'board' } }),
		),
		'allow',
	);
	assert.strictEqual(readCachedKanbanMarker({ frontmatter: { 'kanban-plugin': ' board ' } }), true);
	assert.strictEqual(
		resolveKanbanOpenDecision(
			'md',
			readCachedKanbanMarker({ frontmatter: { 'kanban-plugin': true } }),
		),
		'deny',
	);
	assert.strictEqual(resolveKanbanOpenDecision('md', null), 'inspect');
	assert.strictEqual(resolveKanbanOpenDecision('txt', true), 'deny');
});

void test('uncached file inspection accepts only Markdown with the exact board marker', async () => {
	assert.strictEqual(
		await inspectKanbanBoardFile('md', null, () =>
			Promise.resolve('---\nkanban-plugin: board\n---\n\n## Todo\n'),
		),
		true,
	);
	assert.strictEqual(
		await inspectKanbanBoardFile('md', null, () => Promise.resolve('# Ordinary note\n')),
		false,
	);
});

void test('an uncached candidate remains available for inspection by the open-board command', () => {
	assert.strictEqual(canOfferOpenActiveKanbanBoard('allow'), true);
	assert.strictEqual(canOfferOpenActiveKanbanBoard('inspect'), true);
	assert.strictEqual(canOfferOpenActiveKanbanBoard('deny'), false);
});

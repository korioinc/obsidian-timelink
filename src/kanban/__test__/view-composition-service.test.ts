import { parseBoardStateFromViewData } from '../services/board-markdown.ts';
import { resolveKanbanViewMode } from '../services/board-settings.ts';
import { assert, test } from 'vitest';

void test('parseBoardStateFromViewData returns null for non-kanban markdown', () => {
	const markdown = ['---', 'title: note', '---', '', '# Note'].join('\n');
	assert.strictEqual(
		parseBoardStateFromViewData({
			app: {} as never,
			file: null,
			data: markdown,
		}),
		null,
	);
});

void test('resolveKanbanViewMode returns fallback for unknown values', () => {
	assert.strictEqual(resolveKanbanViewMode('unknown', 'board'), 'board');
	assert.strictEqual(resolveKanbanViewMode(undefined, 'list'), 'list');
});

void test('resolveKanbanViewMode keeps supported modes', () => {
	assert.strictEqual(resolveKanbanViewMode('board', 'list'), 'board');
	assert.strictEqual(resolveKanbanViewMode('table', 'board'), 'table');
	assert.strictEqual(resolveKanbanViewMode('list', 'table'), 'list');
});

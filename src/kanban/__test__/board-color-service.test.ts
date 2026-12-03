import { readKanbanBoardColorFromMarkdown } from '../../shared/frontmatter/kanban-frontmatter.ts';
import { resolveBoardColor, updateFrontmatterColor } from '../services/board-settings.ts';
import { createMockFrontmatterApp } from './helpers/mock-frontmatter-app.ts';
import { assert, test } from 'vitest';

void test('resolveBoardColor prefers live markdown color over stale metadata value', () => {
	const file = { path: 'boards/work.md' };
	const { app } = createMockFrontmatterApp({
		[file.path]: {
			'kanban-color': '#112233',
		},
	});
	const markdown = ['---', 'kanban-color: "#445566"', '---', '', '## Todo'].join('\n');
	assert.strictEqual(resolveBoardColor(app, file, markdown), '#445566');
});

void test('resolveBoardColor falls back to markdown when metadata is missing', () => {
	const file = { path: 'boards/work.md' };
	const { app } = createMockFrontmatterApp({});
	const markdown = ['---', 'kanban-color: "#445566"', '---', '', '## Todo'].join('\n');
	assert.strictEqual(resolveBoardColor(app, file, markdown), '#445566');
});

void test('readKanbanBoardColorFromMarkdown parses quoted frontmatter value', () => {
	const markdown = ['---', "kanban-color: '#aBcDeF'", '---', '', '## Todo'].join('\n');
	assert.strictEqual(readKanbanBoardColorFromMarkdown(markdown), '#ABCDEF');
});

void test('readKanbanBoardColorFromMarkdown supports CRLF and case-insensitive key matching', () => {
	const markdown = ['---', 'Kanban-Color: "#0f0f0f"', '---', '', '## Todo'].join('\r\n');
	assert.strictEqual(readKanbanBoardColorFromMarkdown(markdown), '#0F0F0F');
});

void test('updateFrontmatterColor sets and removes key in frontmatter', async () => {
	const file = { path: 'boards/work.md' };
	const { app, frontmatterByPath } = createMockFrontmatterApp();

	await updateFrontmatterColor(app, file, 'kanban-color', '#123456');
	assert.strictEqual(frontmatterByPath[file.path]?.['kanban-color'], '#123456');

	await updateFrontmatterColor(app, file, 'kanban-color', undefined);
	assert.strictEqual(frontmatterByPath[file.path]?.['kanban-color'], undefined);

	frontmatterByPath[file.path] = { 'Kanban-Color': '#0F0F0F' };
	await updateFrontmatterColor(app, file, 'kanban-color', '#224466');
	assert.deepEqual(frontmatterByPath[file.path], { 'kanban-color': '#224466' });
	assert.strictEqual(resolveBoardColor(app, file, '## Todo\n'), '#224466');

	frontmatterByPath[file.path] = { 'Kanban-Color': '#0F0F0F' };
	await updateFrontmatterColor(app, file, 'kanban-color', undefined);
	assert.deepEqual(frontmatterByPath[file.path], {});
	assert.strictEqual(resolveBoardColor(app, file, '## Todo\n'), undefined);
});

void test('resolveBoardColor does not resurrect deleted color from stale metadata cache when live frontmatter exists', () => {
	const file = { path: 'boards/work.md' };
	const { app } = createMockFrontmatterApp({
		[file.path]: {
			'kanban-plugin': 'board',
			'kanban-color': '#112233',
		},
	});
	const markdownWithoutColor = ['---', 'kanban-plugin: board', '---', '', '## Todo'].join('\n');

	assert.strictEqual(resolveBoardColor(app, file, markdownWithoutColor), undefined);
});

void test('resolveBoardColor resolves mixed-case Kanban-Color from metadata cache without YAML frontmatter', () => {
	const file = { path: 'boards/work.md' };
	const { app } = createMockFrontmatterApp({
		[file.path]: {
			'Kanban-Color': '#112233',
		},
	});

	assert.strictEqual(resolveBoardColor(app, file, '## Todo\n- [ ] Card\n'), '#112233');
});

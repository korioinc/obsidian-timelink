import {
	extractFrontmatterMatch,
	normalizeMarkdownNewlines,
} from '../../shared/frontmatter/markdown-frontmatter.ts';
import { findKanbanSettingsFooterBlock } from '../../shared/kanban/board-markdown-scan.ts';
import { parseKanbanBoard, serializeKanbanBoard } from '../services/board-markdown.ts';
import { parseBoardSettingsFooterWithExtras } from '../services/board-settings.ts';
import { assert, test } from 'vitest';

const extractSettingsFooterJson = (markdown: string): string | null => {
	const normalized = normalizeMarkdownNewlines(markdown);
	const fmMatch = extractFrontmatterMatch(normalized);
	const body = fmMatch ? normalized.slice(fmMatch.endOffset) : normalized;
	const block = findKanbanSettingsFooterBlock(body.split('\n'));
	return block?.json ? block.json : null;
};

void test('extractSettingsFooterJson returns settings JSON text from footer block', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'- [ ] Sample',
		'',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
	].join('\n');

	assert.strictEqual(extractSettingsFooterJson(markdown), '{"show-add-list":false}');
});

void test('extractSettingsFooterJson ignores settings-like markers inside fenced code blocks', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'```markdown',
		'%% kanban:settings',
		'```',
		'{"show-add-list":true}',
		'```',
		'%%',
		'```',
		'',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
	].join('\n');

	assert.strictEqual(extractSettingsFooterJson(markdown), '{"show-add-list":false}');
});

void test('extractSettingsFooterJson ignores malformed footer structures', () => {
	const markdown = [
		'## Todo',
		'- [ ] One',
		'',
		'%% kanban:settings',
		'```',
		'{invalid}',
		'%%',
	].join('\n');

	assert.strictEqual(extractSettingsFooterJson(markdown), null);
});

void test('serializeKanbanBoard preserves trailing prose and settings footer across round-trip', () => {
	const existing = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Item',
		'',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
		'',
		'Trailing section preserved',
	].join('\n');

	const board = parseKanbanBoard(existing);
	const serialized = serializeKanbanBoard(board, existing);

	assert.strictEqual(board.settings['show-add-list'], false);
	assert.include(serialized, '%% kanban:settings\n```\n{"show-add-list":false}\n```\n%%');
	assert.include(serialized, 'Trailing section preserved');
	assert.isAbove(
		serialized.indexOf('Trailing section preserved'),
		serialized.indexOf('%% kanban:settings'),
	);
});

void test('extractSettingsFooterJson ignores backticks inside YAML frontmatter block scalars', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'notes: |',
		'  ```',
		'  example',
		'---',
		'',
		'## Todo',
		'- [ ] Item',
		'',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
	].join('\n');

	assert.strictEqual(extractSettingsFooterJson(markdown), '{"show-add-list":false}');
});

void test('serializeKanbanBoard preserves foreign settings footer keys across edits and defaults', () => {
	const existing = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Item',
		'',
		'%% kanban:settings',
		'```',
		'{"kanban-plugin":"basic","lane-width":280,"show-checkboxes":false,"show-add-list":false}',
		'```',
		'%%',
		'',
	].join('\n');

	const parsed = parseKanbanBoard(existing);
	parsed.settings['show-add-list'] = true;

	const serializedWithDefaults = serializeKanbanBoard(parsed, existing);
	const extractedJson = extractSettingsFooterJson(serializedWithDefaults);
	assert.ok(extractedJson);
	assert.deepEqual(JSON.parse(extractedJson), {
		'kanban-plugin': 'basic',
		'lane-width': 280,
		'show-checkboxes': false,
	});
});

void test('findKanbanSettingsFooterBlock ignores tab-indented card blocks and 4-space indented code blocks', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Document footer format',
		'\t%% kanban:settings',
		'\t```',
		'\t{"show-add-list":true}',
		'\t```',
		'\t%%',
		'',
		'- [ ] Document footer in 2-space indented card',
		'  ```markdown',
		'  %% kanban:settings',
		'  ```',
		'  {"show-add-list":true}',
		'  ```',
		'  %%',
		'  ```',
		'',
		'    %% kanban:settings',
		'    ```',
		'    {"show-add-list":true}',
		'    ```',
		'    %%',
		'',
		'## Done',
		'',
		'- [x] Real card after examples',
		'',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
		'',
	].join('\n');

	const parsed = parseKanbanBoard(markdown);
	assert.strictEqual(parsed.lanes.length, 2);
	assert.strictEqual(parsed.lanes[1]?.cards[0]?.title, 'Real card after examples');
	assert.strictEqual(parsed.settings['show-add-list'], false);
	assert.strictEqual(extractSettingsFooterJson(markdown), '{"show-add-list":false}');
});

void test('findKanbanSettingsFooterBlock handles blank lines before card continuations, tab code blocks, and 1-3 space footers', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Card with blank line before continuation',
		'',
		'  %% kanban:settings',
		'  ```',
		'  {"show-add-list":true}',
		'  ```',
		'  %%',
		'',
		'Top-level prose before tab block',
		'',
		'\t%% kanban:settings',
		'\t```',
		'\t{"show-add-list":true}',
		'\t```',
		'\t%%',
		'',
		'## Done',
		'',
		'- [x] After tab code block',
		'',
		'Top-level notes',
		'',
		'   %% kanban:settings',
		'   ```',
		'   {"show-add-list":false}',
		'   ```',
		'   %%',
	].join('\n');

	const parsed = parseKanbanBoard(markdown);
	assert.strictEqual(parsed.lanes.length, 2);
	assert.strictEqual(parsed.lanes[1]?.cards[0]?.title, 'After tab code block');
	assert.strictEqual(parsed.settings['show-add-list'], false);
	assert.strictEqual(extractSettingsFooterJson(markdown), '{"show-add-list":false}');
});

void test('parseKanbanBoard ignores __proto__, constructor, and prototype keys in settings footer JSON', () => {
	const markdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Item',
		'',
		'%% kanban:settings',
		'```',
		'{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"lane-width":280,"show-add-list":false}',
		'```',
		'%%',
	].join('\n');

	const footerJson = extractSettingsFooterJson(markdown);
	const { preservedFooterKeys } = parseBoardSettingsFooterWithExtras(footerJson);
	assert.strictEqual(Object.getPrototypeOf(preservedFooterKeys), Object.prototype);
	assert.strictEqual(Object.prototype.hasOwnProperty.call(preservedFooterKeys, '__proto__'), false);
	assert.strictEqual(preservedFooterKeys.polluted, undefined);

	const parsed = parseKanbanBoard(markdown);
	assert.strictEqual(({} as Record<string, unknown>).polluted, undefined);
	assert.strictEqual(parsed.settings['show-add-list'], false);

	const serialized = serializeKanbanBoard(parsed, markdown);
	const extractedJson = extractSettingsFooterJson(serialized);
	assert.ok(extractedJson);
	assert.deepEqual(JSON.parse(extractedJson), {
		'lane-width': 280,
		'show-add-list': false,
	});
	assert.notInclude(extractedJson, '__proto__');
	assert.notInclude(extractedJson, 'constructor');
	assert.notInclude(extractedJson, 'prototype');
});

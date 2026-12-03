import {
	collectTopLevelFrontmatterKeys,
	extractFrontmatterBody,
	hasOnlyAllowedFrontmatterKeysAndEmptyBody,
	parseFrontmatterValue,
	stripFrontmatterBlock,
} from '../../frontmatter/markdown-frontmatter.ts';
import { assert, test } from 'vitest';

void test('extractFrontmatterBody handles LF, CRLF, and BOM inputs', () => {
	const lfMarkdown = [
		'---',
		'kanban-plugin: board',
		'kanban-color: "#aabbcc"',
		'---',
		'# Title',
	].join('\n');
	const crlfMarkdown = `\uFEFF${lfMarkdown.replace(/\n/g, '\r\n')}`;
	const expected = 'kanban-plugin: board\nkanban-color: "#aabbcc"';
	assert.strictEqual(extractFrontmatterBody(lfMarkdown), expected);
	assert.strictEqual(extractFrontmatterBody(crlfMarkdown), expected);
	assert.strictEqual(extractFrontmatterBody('# no frontmatter'), undefined);
});

void test('collectTopLevelFrontmatterKeys ignores nested indented YAML keys and keeps top-level keys', () => {
	const body = ['title: test', 'meta:', '  kanban-plugin: board', 'top_key: true'].join('\n');
	const keys = collectTopLevelFrontmatterKeys(body);
	assert.strictEqual(keys.includes('kanban-plugin'), false);
	assert.strictEqual(keys.includes('title'), true);
	assert.deepEqual(keys, ['title', 'meta', 'top_key']);
});

void test('extractFrontmatterBody keeps unindented YAML sequence lines inside frontmatter', () => {
	const markdown = [
		'---',
		'tags:',
		'- work',
		'- ops',
		'title: Sequence Note',
		'---',
		'# Body',
	].join('\n');
	assert.strictEqual(
		extractFrontmatterBody(markdown),
		['tags:', '- work', '- ops', 'title: Sequence Note'].join('\n'),
	);
	assert.strictEqual(stripFrontmatterBlock(markdown), '# Body');
});

void test('stripFrontmatterBlock handles CRLF/BOM and ignores --- inside body content', () => {
	const markdown = '\uFEFF---\r\ntitle: Note\r\n---\r\nBody line\r\n---\r\nMore text';
	assert.strictEqual(stripFrontmatterBlock(markdown), 'Body line\n---\nMore text');
});

void test('parseFrontmatterValue handles quoted and raw values', () => {
	const body = ['kanban-color: "#abc"', 'event-color: "#00FFAA"', "other-color: '#112233'"].join(
		'\n',
	);
	assert.strictEqual(parseFrontmatterValue(body, 'kanban-color'), '#abc');
	assert.strictEqual(parseFrontmatterValue(body, 'event-color'), '#00FFAA');
	assert.strictEqual(parseFrontmatterValue(body, 'other-color'), '#112233');
	assert.strictEqual(parseFrontmatterValue(body, 'missing'), undefined);
});

void test('parseFrontmatterValue supports case-insensitive mode', () => {
	const body = ['Kanban-Color: "#aBcDeF"'].join('\n');
	assert.strictEqual(parseFrontmatterValue(body, 'kanban-color'), undefined);
	assert.strictEqual(
		parseFrontmatterValue(body, 'kanban-color', { caseInsensitive: true }),
		'#aBcDeF',
	);
});

void test('collectTopLevelFrontmatterKeys handles Unicode, spaces, quoted keys, and rejects URLs', () => {
	const body = [
		'제목: "메모"',
		'My Property: value',
		'"custom: key": 1',
		"'single''key': 2",
		'notes: |',
		'  nested-line: ignored',
	].join('\n');
	assert.deepEqual(collectTopLevelFrontmatterKeys(body), [
		'제목',
		'My Property',
		'custom: key',
		"single'key",
		'notes',
	]);

	const urlSeparator = ['---', 'https://example.com/path', '---', 'Kept'].join('\n');
	assert.strictEqual(stripFrontmatterBlock(urlSeparator), urlSeparator);
});

void test('hasOnlyAllowedFrontmatterKeysAndEmptyBody preserves notes with user properties or body', () => {
	assert.strictEqual(
		hasOnlyAllowedFrontmatterKeysAndEmptyBody(
			['---', 'timelinkEvent: "[[Events/A.md]]"', '---', ''].join('\n'),
			['timelinkEvent'],
		),
		true,
	);
	assert.strictEqual(
		hasOnlyAllowedFrontmatterKeysAndEmptyBody(
			['---', 'timelinkEvent: "[[Events/A.md]]"', '작성자: 홍길동', '---', ''].join('\n'),
			['timelinkEvent'],
		),
		false,
	);
	assert.strictEqual(
		hasOnlyAllowedFrontmatterKeysAndEmptyBody(
			['---', 'timelinkEvent: "[[Events/A.md]]"', '---', 'Note text'].join('\n'),
			['timelinkEvent'],
		),
		false,
	);
});

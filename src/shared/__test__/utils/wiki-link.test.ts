import {
	extractFirstMarkdownOrWikiLinkPath,
	extractMarkdownLinkPath,
	extractWikiLinkPath,
	extractWikiLinkSubpath,
	findFirstInlineLinkSpan,
	parseWikiLinkParts,
	sanitizeWikiLinkAlias,
	unescapeWikiSegment,
} from '../../utils/wiki-link.ts';
import { assert, test } from 'vitest';

void test('findFirstInlineLinkSpan parses first wikilink path and ignores embeds/invalid wikilinks', () => {
	assert.deepEqual(findFirstInlineLinkSpan('[[folder/task|Alias]]'), {
		kind: 'wiki',
		index: 0,
		endIndex: 21,
		linktext: 'folder/task|Alias',
		path: 'folder/task',
	});
	assert.deepEqual(findFirstInlineLinkSpan('prefix [[folder/task#section|Alias]] suffix'), {
		kind: 'wiki',
		index: 7,
		endIndex: 36,
		linktext: 'folder/task#section|Alias',
		path: 'folder/task',
	});
	assert.strictEqual(findFirstInlineLinkSpan('plain text'), null);
	assert.strictEqual(findFirstInlineLinkSpan('[[|Alias]]'), null);
	assert.strictEqual(findFirstInlineLinkSpan(undefined), null);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('![[Embedded.png]] and [[Tasks/Real Note#Heading|Alias]]'),
		'Tasks/Real Note',
	);
	assert.strictEqual(extractFirstMarkdownOrWikiLinkPath('Only ![[Embed.md]] here'), null);
});

void test('parseWikiLinkParts parses path, subpath, and alias', () => {
	assert.deepEqual(parseWikiLinkParts('project/note#Heading|Alias'), {
		path: 'project/note',
		subpath: '#Heading',
		alias: 'Alias',
	});
	assert.deepEqual(parseWikiLinkParts('[[project/note#^block|Alias]]'), {
		path: 'project/note',
		subpath: '#^block',
		alias: 'Alias',
	});
});

void test('extractWikiLinkPath and extractWikiLinkSubpath return normalized values', () => {
	assert.strictEqual(extractWikiLinkPath('project/note#Heading|Alias'), 'project/note');
	assert.strictEqual(extractWikiLinkSubpath('project/note#Heading|Alias'), '#Heading');
	assert.strictEqual(extractWikiLinkPath(''), null);
	assert.strictEqual(extractWikiLinkPath('   '), null);
	assert.strictEqual(extractWikiLinkPath('|Alias'), null);
	assert.strictEqual(extractWikiLinkSubpath('project/note|Alias'), '');
	assert.strictEqual(extractWikiLinkSubpath('project/note'), '');
	assert.deepEqual(parseWikiLinkParts('Folder/Note\\|A|Display Alias'), {
		path: 'Folder/Note|A',
		subpath: '',
		alias: 'Display Alias',
	});
});

void test('sanitizeWikiLinkAlias normalizes newlines, escapes backslash/pipe/brackets, and round-trips through inline links', () => {
	assert.strictEqual(sanitizeWikiLinkAlias('Fix | [[card]] edge'), 'Fix \\| \\[\\[card\\]\\] edge');
	assert.strictEqual(sanitizeWikiLinkAlias('Line 1\r\nLine 2\nLine 3'), 'Line 1 Line 2 Line 3');
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath(
			`[[Events/Note.md|${sanitizeWikiLinkAlias('Part 1\nPart 2')}]]`,
		),
		'Events/Note.md',
	);

	for (const rawTitle of ['Fix path C:\\', 'Task 1]', 'foo\\]]', 'Task [1]']) {
		const safeAlias = sanitizeWikiLinkAlias(rawTitle);
		const wiki = `[[Events/Note.md|${safeAlias}]]`;
		const md = `[${safeAlias}](Events/Note.md)`;

		assert.strictEqual(extractFirstMarkdownOrWikiLinkPath(wiki), 'Events/Note.md');
		assert.strictEqual(extractFirstMarkdownOrWikiLinkPath(md), 'Events/Note.md');
		assert.strictEqual(parseWikiLinkParts(wiki)?.alias, rawTitle);

		const mdSpan = findFirstInlineLinkSpan(md);
		assert.strictEqual(mdSpan?.kind, 'markdown');
		assert.strictEqual(
			unescapeWikiSegment(mdSpan?.kind === 'markdown' ? mdSpan.label : ''),
			rawTitle,
		);
	}
});

void test('extractFirstMarkdownOrWikiLinkPath parses balanced parentheses, angle brackets, escapes, and titles', () => {
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Standup](Events/2026-05-01%20Standup%20(2).md)'),
		'Events/2026-05-01 Standup (2).md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Standup](Events/2026-05-01 Standup (2).md#Heading)'),
		'Events/2026-05-01 Standup (2).md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Standup](<Events/Foo (2).md> "Title (copy)")'),
		'Events/Foo (2).md',
	);
	assert.strictEqual(extractMarkdownLinkPath('<Events/Foo (2).md> "Title"'), 'Events/Foo (2).md');
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Standup](Events/Foo\\(2\\).md)'),
		'Events/Foo(2).md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Standup](Events/Foo.md "Title (with paren)")'),
		'Events/Foo.md',
	);
});

void test('extractFirstMarkdownOrWikiLinkPath skips external URLs and prefers earlier link kind', () => {
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath(
			'[Docs](https://example.com/a_(b)) [Local](Events/Local%20(2).md)',
		),
		'Events/Local (2).md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[[Events/First]] and [Second](Events/Second.md)'),
		'Events/First',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[First](Events/First.md) and [[Events/Second]]'),
		'Events/First.md',
	);
});

void test('extractFirstMarkdownOrWikiLinkPath ignores links nested inside embeds and external links', () => {
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('![caption [inner](Events/Local.md)](banner.png)'),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('![[Banner|See [link](Events/Local.md)]]'),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Docs [inner](Events/Local.md)](https://example.com)'),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Docs](https://example.com/[inner](Events/Local.md))'),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath(
			'[Docs](https://example.com "See [inner](Events/Local.md)")',
		),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[Docs [[Events/Secret]]](https://example.com)'),
		null,
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath(
			'[Docs [[Events/Secret]]](https://example.com) [Local](Events/Local.md)',
		),
		'Events/Local.md',
	);
});

void test('extractFirstMarkdownOrWikiLinkPath supports apostrophes and bracketed aliases', () => {
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](Events/Jane's (2).md)"),
		"Events/Jane's (2).md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](Events/Note '26.md)"),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](Events/Note '26.md)\nNext line"),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[First](Events/Note '26.md)\n[Second](Events/Other.md)"),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[First](Events/Note '26.md) [Second](Events/Note '27.md)"),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](Events/Note '26.md) (Jane's copy)"),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath(
			"[First](Events/Note '26.md) [Second](Events/Other.md 'hi')",
		),
		"Events/Note '26.md",
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](<Events/Foo.md> 'It\\'s fine')"),
		'Events/Foo.md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath("[Standup](Events/Foo.md 'It\\'s :)')"),
		'Events/Foo.md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[[1] Task](Events/Task.md)'),
		'Events/Task.md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[[Cards/Task.md|Task \\[\\[sub\\]\\]]]'),
		'Cards/Task.md',
	);
	assert.strictEqual(
		extractFirstMarkdownOrWikiLinkPath('[[Cards/Task.md|Task [1] done]]'),
		'Cards/Task.md',
	);
	const bracketedSpan = findFirstInlineLinkSpan('[[Cards/Task.md|Task [1]]]');
	assert.deepEqual(bracketedSpan, {
		kind: 'wiki',
		index: 0,
		endIndex: 26,
		linktext: 'Cards/Task.md|Task [1]',
		path: 'Cards/Task.md',
	});
	assert.deepEqual(
		parseWikiLinkParts(bracketedSpan?.kind === 'wiki' ? bracketedSpan.linktext : ''),
		{
			path: 'Cards/Task.md',
			subpath: '',
			alias: 'Task [1]',
		},
	);
	assert.deepEqual(parseWikiLinkParts('Cards/Task.md|Task \\[\\[sub\\]\\]'), {
		path: 'Cards/Task.md',
		subpath: '',
		alias: 'Task [[sub]]',
	});
});

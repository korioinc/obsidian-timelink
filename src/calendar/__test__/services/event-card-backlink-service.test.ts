import {
	TIMELINK_CARD_KEY,
	TIMELINK_EVENT_KEY,
} from '../../../shared/frontmatter/file-frontmatter';
import {
	clearLinkedCardEventBacklink,
	createLinkedCardEventBacklinkSnapshot,
	extractLinkedCardPathFromFrontmatter,
	resolveLinkedCardFileFromFrontmatter,
	restoreLinkedCardEventBacklink,
	syncLinkedCardEventBacklink,
	trashLinkedCardNoteIfBodyEmpty,
} from '../../services/event-card-backlink-service';
import type { App } from 'obsidian';
import { assert, expect, test } from 'vitest';

const createMockApp = (
	cardFile: { path: string } | null,
	frontmatterByPath: Record<string, Record<string, unknown>>,
	trashCalls: string[] = [],
	markdownByPath: Record<string, string> = {},
): App =>
	({
		metadataCache: {
			getFirstLinkpathDest: (linkPath: string, sourcePath: string) => {
				assert.strictEqual(linkPath, 'Cards/Backlog card');
				assert.strictEqual(sourcePath, 'Events/2026-03-05 test.md');
				return cardFile;
			},
		},
		fileManager: {
			processFrontMatter: (
				file: { path: string },
				updater: (frontmatter: Record<string, unknown>) => void,
			) => {
				const nextFrontmatter = frontmatterByPath[file.path] ?? {};
				frontmatterByPath[file.path] = nextFrontmatter;
				updater(nextFrontmatter);
				return Promise.resolve();
			},
			generateMarkdownLink: (
				file: { path: string },
				_sourcePath: string,
				_subpath: string,
				alias: string,
			) => (alias ? `[[${file.path}|${alias}]]` : `[[${file.path}]]`),
			trashFile: (file: { path: string }) => {
				trashCalls.push(file.path);
				return Promise.resolve();
			},
		},
		vault: {
			cachedRead: (file: { path: string }) => Promise.resolve(markdownByPath[file.path] ?? ''),
		},
	}) as unknown as App;

void test('clearLinkedCardEventBacklink removes event link from linked card frontmatter', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {
			[TIMELINK_EVENT_KEY]: '[[Events/old.md|Old]]',
		},
	};
	const app = createMockApp(cardFile, frontmatterByPath);

	await clearLinkedCardEventBacklink(app, 'Events/2026-03-05 test.md', {
		[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
	});

	assert.strictEqual(frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY], undefined);
});

void test('syncLinkedCardEventBacklink writes updated event link to linked card frontmatter', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const eventFile = { path: 'Events/2026-03-05 test.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {},
	};
	const app = createMockApp(cardFile, frontmatterByPath);

	await syncLinkedCardEventBacklink({
		app,
		eventFile,
		sourcePath: 'Events/2026-03-05 test.md',
		eventTitle: 'Event title',
		frontmatter: {
			[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
		},
	});

	assert.strictEqual(
		frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY],
		'[[Events/2026-03-05 test.md|Event title]]',
	);
});

void test('linked-card backlink snapshot restores the exact previous property', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {
			[TIMELINK_EVENT_KEY]: '[[Events/old.md|Old]]',
		},
	};
	const app = createMockApp(cardFile, frontmatterByPath);
	const snapshot = createLinkedCardEventBacklinkSnapshot();

	await syncLinkedCardEventBacklink({
		app,
		eventFile: { path: 'Events/2026-03-05 test.md' },
		sourcePath: 'Events/2026-03-05 test.md',
		eventTitle: 'Event title',
		frontmatter: { [TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]' },
		rollbackSnapshot: snapshot,
	});
	await restoreLinkedCardEventBacklink(app, snapshot);

	assert.strictEqual(
		frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY],
		'[[Events/old.md|Old]]',
	);
});

void test('linked-card backlink rollback preserves a concurrent user edit', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: { [TIMELINK_EVENT_KEY]: '[[Events/old.md|Old]]' },
	};
	const app = createMockApp(cardFile, frontmatterByPath);
	const snapshot = createLinkedCardEventBacklinkSnapshot();

	await syncLinkedCardEventBacklink({
		app,
		eventFile: { path: 'Events/2026-03-05 test.md' },
		sourcePath: 'Events/2026-03-05 test.md',
		eventTitle: 'Event title',
		frontmatter: { [TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]' },
		rollbackSnapshot: snapshot,
	});
	frontmatterByPath[cardFile.path]![TIMELINK_EVENT_KEY] = '[[Events/user-edit.md|User edit]]';

	await expect(restoreLinkedCardEventBacklink(app, snapshot)).rejects.toThrow(
		'Linked card frontmatter changed',
	);
	assert.strictEqual(
		frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY],
		'[[Events/user-edit.md|User edit]]',
	);
});

void test('event-card backlink helpers no-op when linked card does not exist', async () => {
	const frontmatterByPath: Record<string, Record<string, unknown>> = {};
	const app = createMockApp(null, frontmatterByPath);

	await clearLinkedCardEventBacklink(app, 'Events/2026-03-05 test.md', {
		[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
	});
	await syncLinkedCardEventBacklink({
		app,
		eventFile: { path: 'Events/2026-03-05 test.md' },
		sourcePath: 'Events/2026-03-05 test.md',
		eventTitle: 'Event title',
		frontmatter: {
			[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
		},
	});

	assert.deepEqual(frontmatterByPath, {});
});

void test('trashLinkedCardNoteIfBodyEmpty trashes linked card file with frontmatter only', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {};
	const trashCalls: string[] = [];
	const app = createMockApp(cardFile, frontmatterByPath, trashCalls, {
		[cardFile.path]: [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/2026-03-05 test.md]]"`,
			'---',
			'',
		].join('\n'),
	});

	const deleted = await trashLinkedCardNoteIfBodyEmpty(app, 'Events/2026-03-05 test.md', {
		[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
	});

	assert.strictEqual(deleted, true);
	assert.deepEqual(trashCalls, [cardFile.path]);
});

void test('trashLinkedCardNoteIfBodyEmpty keeps linked card file with body and removes event link', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {
			[TIMELINK_EVENT_KEY]: '[[Events/2026-03-05 test.md|Event title]]',
		},
	};
	const trashCalls: string[] = [];
	const app = createMockApp(cardFile, frontmatterByPath, trashCalls, {
		[cardFile.path]: [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/2026-03-05 test.md]]"`,
			'---',
			'',
			'# Saved notes',
		].join('\n'),
	});

	const deleted = await trashLinkedCardNoteIfBodyEmpty(app, 'Events/2026-03-05 test.md', {
		[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
	});

	assert.strictEqual(deleted, false);
	assert.deepEqual(trashCalls, []);
	assert.strictEqual(frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY], undefined);
});

void test('trashLinkedCardNoteIfBodyEmpty no-ops when event has no linked card file', async () => {
	const frontmatterByPath: Record<string, Record<string, unknown>> = {};
	const trashCalls: string[] = [];
	const app = createMockApp(null, frontmatterByPath, trashCalls);

	const deleted = await trashLinkedCardNoteIfBodyEmpty(app, 'Events/2026-03-05 test.md', {});

	assert.strictEqual(deleted, false);
	assert.deepEqual(trashCalls, []);
});

void test('extractLinkedCardPathFromFrontmatter returns first wikilink path and rejects missing values', () => {
	assert.strictEqual(
		extractLinkedCardPathFromFrontmatter({
			[TIMELINK_CARD_KEY]: '[[Cards/My card|Card]]',
		}),
		'Cards/My card',
	);
	assert.strictEqual(extractLinkedCardPathFromFrontmatter(undefined), null);
	assert.strictEqual(extractLinkedCardPathFromFrontmatter({ [TIMELINK_CARD_KEY]: 1 }), null);
	assert.strictEqual(extractLinkedCardPathFromFrontmatter({ [TIMELINK_CARD_KEY]: '' }), null);
});

void test('resolveLinkedCardFileFromFrontmatter resolves linked file or skips cache lookup when absent', () => {
	const expectedFile = { path: 'Cards/My card.md' };
	const appWithLink = {
		metadataCache: {
			getFirstLinkpathDest: (linkPath: string, sourcePath: string) => {
				assert.strictEqual(linkPath, 'Cards/My card');
				assert.strictEqual(sourcePath, 'Events/Example.md');
				return expectedFile;
			},
		},
	};
	assert.strictEqual(
		resolveLinkedCardFileFromFrontmatter(appWithLink as never, 'Events/Example.md', {
			[TIMELINK_CARD_KEY]: '[[Cards/My card]]',
		}),
		expectedFile,
	);

	const appWithoutLink = {
		metadataCache: {
			getFirstLinkpathDest: () => {
				throw new Error('must not be called');
			},
		},
	};
	assert.strictEqual(
		resolveLinkedCardFileFromFrontmatter(appWithoutLink as never, 'Events/Example.md', {}),
		null,
	);
});

void test('trashLinkedCardNoteIfBodyEmpty strips frontmatter from live markdown without trusting stale cache', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {
			[TIMELINK_EVENT_KEY]: '[[Events/2026-03-05 test.md]]',
		},
	};
	const trashCalls: string[] = [];
	const app = createMockApp(cardFile, frontmatterByPath, trashCalls, {
		[cardFile.path]: '---\notherProp: value\n---\n\nLive body survives cache lag',
	});

	const deleted = await trashLinkedCardNoteIfBodyEmpty(app, 'Events/2026-03-05 test.md', {
		[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
	});

	assert.strictEqual(deleted, false);
	assert.deepEqual(trashCalls, []);
});

void test('syncLinkedCardEventBacklink sanitizes wikilink delimiters in the event alias', async () => {
	const cardFile = { path: 'Cards/Backlog card.md' };
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[cardFile.path]: {},
	};
	const app = createMockApp(cardFile, frontmatterByPath);

	await syncLinkedCardEventBacklink({
		app,
		eventFile: { path: 'Events/2026-03-05 Fix Spec.md' },
		sourcePath: 'Events/2026-03-05 test.md',
		eventTitle: 'Fix | [[Spec]]\nPart 2\r\nNotes',
		frontmatter: {
			[TIMELINK_CARD_KEY]: '[[Cards/Backlog card]]',
		},
	});

	assert.strictEqual(
		frontmatterByPath[cardFile.path]?.[TIMELINK_EVENT_KEY],
		'[[Events/2026-03-05 Fix Spec.md|Fix \\| \\[\\[Spec\\]\\] Part 2 Notes]]',
	);
});

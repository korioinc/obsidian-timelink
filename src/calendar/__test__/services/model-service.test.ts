import type { CalendarEvent } from '../../../shared/event/types';
import {
	TIMELINK_CARD_KEY,
	TIMELINK_EVENT_KEY,
} from '../../../shared/frontmatter/file-frontmatter.ts';
import { buildEventFilename } from '../../services/event-note-storage.ts';
import { FullNoteCalendar } from '../../services/model-service.ts';
import { TFile, TFolder, type App } from 'obsidian';
import { assert, expect, test, vi } from 'vitest';

const createVirtualVaultApp = () => {
	const filesByPath = new Map<string, TFile | TFolder>();
	const markdownByPath = new Map<string, string>();
	const frontmatterByPath = new Map<string, Record<string, unknown>>();
	const trashedPaths: string[] = [];

	const calendarFolder = new TFolder();
	calendarFolder.path = 'Events';
	calendarFolder.name = 'Events';
	filesByPath.set('Events', calendarFolder);

	const addFile = (
		path: string,
		markdown: string,
		frontmatter?: Record<string, unknown>,
	): TFile => {
		const file = new TFile();
		file.path = path;
		const name = path.split('/').at(-1) ?? path;
		file.name = name;
		file.basename = name.replace(/\.md$/i, '');
		filesByPath.set(path, file);
		markdownByPath.set(path, markdown);
		if (frontmatter) {
			frontmatterByPath.set(path, frontmatter);
		}
		return file;
	};

	let createGate: Promise<void> | null = null;
	let releaseCreateGate: (() => void) | null = null;

	const holdNextCreate = () => {
		createGate = new Promise<void>((resolve) => {
			releaseCreateGate = resolve;
		});
	};

	const releaseCreate = () => {
		releaseCreateGate?.();
		createGate = null;
		releaseCreateGate = null;
	};

	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => filesByPath.get(path) ?? null,
			createFolder: (path: string) => {
				const folder = new TFolder();
				folder.path = path;
				folder.name = path.split('/').at(-1) ?? path;
				filesByPath.set(path, folder);
				return Promise.resolve();
			},
			create: async (path: string, contents: string) => {
				if (createGate) {
					await createGate;
				}
				if (filesByPath.has(path)) {
					throw new Error(`File already exists: ${path}`);
				}
				return addFile(path, contents);
			},
			read: (file: TFile) => Promise.resolve(markdownByPath.get(file.path) ?? ''),
			cachedRead: (file: TFile) => Promise.resolve(markdownByPath.get(file.path) ?? ''),
			rename: (file: TFile, nextPath: string) => {
				const prevPath = file.path;
				const content = markdownByPath.get(prevPath) ?? '';
				const fm = frontmatterByPath.get(prevPath);
				filesByPath.delete(prevPath);
				markdownByPath.delete(prevPath);
				frontmatterByPath.delete(prevPath);
				file.path = nextPath;
				file.name = nextPath.split('/').at(-1) ?? nextPath;
				file.basename = file.name.replace(/\.md$/i, '');
				filesByPath.set(nextPath, file);
				markdownByPath.set(nextPath, content);
				if (fm) frontmatterByPath.set(nextPath, fm);
				return Promise.resolve();
			},
		},
		metadataCache: {
			getFileCache: (file: TFile) => {
				const fm = frontmatterByPath.get(file.path);
				return fm ? { frontmatter: fm } : null;
			},
			getFirstLinkpathDest: (linkPath: string) => {
				const normalized = linkPath.endsWith('.md') ? linkPath : `${linkPath}.md`;
				return filesByPath.get(normalized) ?? null;
			},
		},
		fileManager: {
			trashFile: (file: TFile) => {
				trashedPaths.push(file.path);
				filesByPath.delete(file.path);
				return Promise.resolve();
			},
			generateMarkdownLink: (file: TFile, _sourcePath: string, _subpath: string, alias: string) =>
				alias ? `[[${file.path}|${alias}]]` : `[[${file.path}]]`,
			processFrontMatter: (
				file: TFile,
				updater: (frontmatter: Record<string, unknown>) => void,
			) => {
				const fm = frontmatterByPath.get(file.path) ?? {};
				frontmatterByPath.set(file.path, fm);
				updater(fm);
				return Promise.resolve();
			},
		},
	} as unknown as App;

	return {
		app,
		addFile,
		frontmatterByPath,
		trashedPaths,
		holdNextCreate,
		releaseCreate,
	};
};

const sampleEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
	title: 'Standup',
	allDay: true,
	taskEvent: false,
	date: '2026-05-01',
	...overrides,
});

void test('buildEventFilename sanitizes unsupported and wikilink delimiter characters', () => {
	const filename = buildEventFilename(
		sampleEvent({
			date: '2026-03-02',
			title: 'Roadmap / Q2: core*api?<>"|#42 ^ref [Spec]',
		}),
	);
	assert.strictEqual(filename, '2026-03-02 Roadmap Q2 core api 42 ref Spec.md');
});

void test('FullNoteCalendar.createEvent serializes concurrent creations so collision suffixes never race', async () => {
	const env = createVirtualVaultApp();
	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');

	env.holdNextCreate();
	const firstPromise = calendar.createEvent(sampleEvent());
	const secondPromise = calendar.createEvent(sampleEvent());
	await Promise.resolve();
	env.releaseCreate();

	const [firstLoc, secondLoc] = await Promise.all([firstPromise, secondPromise]);
	assert.strictEqual(firstLoc.file.path, 'Events/2026-05-01 Standup.md');
	assert.strictEqual(secondLoc.file.path, 'Events/2026-05-01 Standup (2).md');
});

void test('FullNoteCalendar.deleteEvent preserves user frontmatter on empty-body card note and resolves cold cache', async () => {
	const env = createVirtualVaultApp();
	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');

	const cardWithProps = env.addFile(
		'Cards/WithProps.md',
		[
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/2026-05-01 EventA.md]]"`,
			'tags: [work]',
			'---',
			'',
		].join('\n'),
		{
			[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 EventA.md]]',
			tags: ['work'],
		},
	);
	const eventA = env.addFile(
		'Events/2026-05-01 EventA.md',
		['---', 'title: EventA', `${TIMELINK_CARD_KEY}: "[[Cards/WithProps]]"`, '---', ''].join('\n'),
		// Cold cache: omit eventA from frontmatterByPath so deleteEvent must read markdown!
	);

	await calendar.deleteEvent({ file: eventA, lineNumber: undefined }, { deleteLinkedNote: true });

	assert.deepEqual(env.trashedPaths, ['Events/2026-05-01 EventA.md']);
	assert.strictEqual(
		env.frontmatterByPath.get(cardWithProps.path)?.[TIMELINK_EVENT_KEY],
		undefined,
	);
	assert.deepEqual(env.frontmatterByPath.get(cardWithProps.path)?.tags, ['work']);

	const disposableCard = env.addFile(
		'Cards/Disposable.md',
		['---', `${TIMELINK_EVENT_KEY}: "[[Events/2026-05-01 EventB.md]]"`, '---', ''].join('\n'),
		{
			[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 EventB.md]]',
		},
	);
	const eventB = env.addFile(
		'Events/2026-05-01 EventB.md',
		['---', 'title: EventB', `${TIMELINK_CARD_KEY}: "[[Cards/Disposable]]"`, '---', ''].join('\n'),
		{
			title: 'EventB',
			[TIMELINK_CARD_KEY]: '[[Cards/Disposable]]',
		},
	);

	await calendar.deleteEvent({ file: eventB, lineNumber: undefined }, { deleteLinkedNote: true });
	assert.include(env.trashedPaths, disposableCard.path);
});

void test('FullNoteCalendar.modifyEvent renames event note, updates frontmatter, and syncs card backlink', async () => {
	const env = createVirtualVaultApp();
	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');

	const cardFile = env.addFile('Cards/Feature.md', 'Body', {
		[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 Old title.md|Old title]]',
	});
	const eventFile = env.addFile('Events/2026-05-01 Old title.md', '---\ntitle: Old title\n---\n', {
		title: 'Old title',
		allDay: true,
		date: '2026-05-01',
		[TIMELINK_CARD_KEY]: '[[Cards/Feature]]',
	});

	let observedPath = '';
	await calendar.modifyEvent(
		{ file: eventFile, lineNumber: undefined },
		sampleEvent({ title: 'Renamed title', date: '2026-05-02' }),
		(loc) => {
			observedPath = loc.file.path;
		},
	);

	assert.strictEqual(observedPath, 'Events/2026-05-02 Renamed title.md');
	assert.strictEqual(eventFile.path, 'Events/2026-05-02 Renamed title.md');
	assert.strictEqual(env.frontmatterByPath.get(eventFile.path)?.title, 'Renamed title');
	assert.strictEqual(
		env.frontmatterByPath.get(cardFile.path)?.[TIMELINK_EVENT_KEY],
		'[[Events/2026-05-02 Renamed title.md|Renamed title]]',
	);
});

void test('FullNoteCalendar.modifyEvent rolls back cleanly without uncertain state when processFrontMatter fails before persisting', async () => {
	const env = createVirtualVaultApp();
	const eventFile = env.addFile('Events/2026-05-01 Original.md', '---\ntitle: Original\n---\n', {
		title: 'Original',
		allDay: true,
		date: '2026-05-01',
	});
	const originalProcessFrontMatter = env.app.fileManager.processFrontMatter.bind(
		env.app.fileManager,
	);
	let failOnce = true;
	env.app.fileManager.processFrontMatter = (file, updater) => {
		if (failOnce) {
			failOnce = false;
			// Simulates Obsidian running updater synchronously while rejecting disk write before persisting.
			const scratch = { ...(env.frontmatterByPath.get(file.path) ?? {}) };
			updater(scratch);
			return Promise.reject(new Error('disk write failed'));
		}
		return originalProcessFrontMatter(file, updater);
	};
	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');

	await expect(
		calendar.modifyEvent(
			{ file: eventFile, lineNumber: undefined },
			sampleEvent({ title: 'Renamed', date: '2026-05-02' }),
			() => undefined,
		),
	).rejects.toSatisfy((error: unknown) => {
		return (
			error instanceof Error &&
			error.message === 'disk write failed' &&
			!('eventStateUncertain' in error)
		);
	});

	assert.strictEqual(eventFile.path, 'Events/2026-05-01 Original.md');
	assert.strictEqual(env.frontmatterByPath.get(eventFile.path)?.title, 'Original');
});

void test('FullNoteCalendar.deleteEvent supports skipLinkedCardCleanup and trusts live disk timelinkCard over stale cache', async () => {
	const env = createVirtualVaultApp();
	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');

	const rollbackCard = env.addFile(
		'Cards/Rollback.md',
		'---\ntimelinkEvent: "[[Events/Old.md]]"\n---\n',
		{ [TIMELINK_EVENT_KEY]: '[[Events/Old.md]]' },
	);
	const rollbackEvent = env.addFile(
		'Events/2026-05-01 Rollback.md',
		`---\n${TIMELINK_CARD_KEY}: "[[Cards/Rollback]]"\n---\n`,
		{ [TIMELINK_CARD_KEY]: '[[Cards/Rollback]]' },
	);
	await calendar.deleteEvent(
		{ file: rollbackEvent, lineNumber: undefined },
		{ skipLinkedCardCleanup: true },
	);
	assert.include(env.trashedPaths, rollbackEvent.path);
	assert.strictEqual(
		env.frontmatterByPath.get(rollbackCard.path)?.[TIMELINK_EVENT_KEY],
		'[[Events/Old.md]]',
	);

	// Stale cache lacks timelinkCard written in step 2 of event creation, while disk has it:
	const freshCard = env.addFile('Cards/Fresh.md', 'Body', {
		[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 Fresh.md]]',
	});
	const freshEvent = env.addFile(
		'Events/2026-05-01 Fresh.md',
		`---\ntitle: Fresh\n${TIMELINK_CARD_KEY}: "[[Cards/Fresh]]"\n---\n`,
		{ title: 'Fresh' },
	);
	await calendar.deleteEvent({ file: freshEvent, lineNumber: undefined });
	assert.strictEqual(env.frontmatterByPath.get(freshCard.path)?.[TIMELINK_EVENT_KEY], undefined);

	// Stale cache still has timelinkCard after manual removal on disk:
	const unlinkedCard = env.addFile('Cards/Unlinked.md', 'Body', {
		[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 Unlinked.md]]',
	});
	const unlinkedEvent = env.addFile(
		'Events/2026-05-01 Unlinked.md',
		'---\ntitle: Unlinked\n---\n',
		{
			title: 'Unlinked',
			[TIMELINK_CARD_KEY]: '[[Cards/Unlinked]]',
		},
	);
	await calendar.deleteEvent({ file: unlinkedEvent, lineNumber: undefined });
	assert.strictEqual(
		env.frontmatterByPath.get(unlinkedCard.path)?.[TIMELINK_EVENT_KEY],
		'[[Events/2026-05-01 Unlinked.md]]',
	);
});

void test('FullNoteCalendar.deleteEvent still resolves and notifies callback when post-trash card cleanup throws', async () => {
	const env = createVirtualVaultApp();
	const cardFile = env.addFile('Cards/BrokenYaml.md', 'Body', {
		[TIMELINK_EVENT_KEY]: '[[Events/2026-05-01 Event.md]]',
	});
	const eventFile = env.addFile(
		'Events/2026-05-01 Event.md',
		`---\ntitle: Event\n${TIMELINK_CARD_KEY}: "[[Cards/BrokenYaml]]"\n---\n`,
		{
			title: 'Event',
			[TIMELINK_CARD_KEY]: '[[Cards/BrokenYaml]]',
		},
	);
	const originalProcessFrontMatter = env.app.fileManager.processFrontMatter.bind(
		env.app.fileManager,
	);
	env.app.fileManager.processFrontMatter = (file, updater) => {
		if (file.path === cardFile.path) {
			return Promise.reject(new Error('yaml failure'));
		}
		return originalProcessFrontMatter(file, updater);
	};

	const calendar = new FullNoteCalendar({ app: env.app }, 'Events');
	const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const cleanupErrors: unknown[] = [];
	try {
		const deleted = await calendar.deleteEvent(
			{ file: eventFile, lineNumber: undefined },
			{
				onLinkedCardCleanupError: (error) => {
					cleanupErrors.push(error);
				},
			},
		);
		assert.strictEqual(deleted.file.path, 'Events/2026-05-01 Event.md');
		assert.deepEqual(env.trashedPaths, ['Events/2026-05-01 Event.md']);
		assert.strictEqual(cleanupErrors.length, 1);
		assert.instanceOf(cleanupErrors[0], Error);
	} finally {
		consoleErrorSpy.mockRestore();
	}
});

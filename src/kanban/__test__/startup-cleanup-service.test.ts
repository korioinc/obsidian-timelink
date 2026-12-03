import { TIMELINK_EVENT_KEY } from '../../shared/frontmatter/file-frontmatter.ts';
import { unlinkFirstInlineLinkTitle } from '../services/startup-cleanup-markdown.ts';
import { cleanupMissingTimelinkEventProperties } from '../services/startup-cleanup.ts';
import { afterEach, assert, test, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
});

type MockFile = {
	path: string;
	basename: string;
};

const createFile = (path: string): MockFile => {
	const name = path.split('/').pop() ?? path;
	return {
		path,
		basename: name.replace(/\.md$/, ''),
	};
};

const createBoardMarkdown = (cardTitle: string): string =>
	['---', 'kanban-plugin: board', '---', '', '## Todo', '', `- [ ] ${cardTitle}`].join('\n') + '\n';

const runCleanup = (
	app: Parameters<typeof cleanupMissingTimelinkEventProperties>[0],
): Promise<Awaited<ReturnType<typeof cleanupMissingTimelinkEventProperties>>> =>
	cleanupMissingTimelinkEventProperties(app);

function createMockApp(params: {
	frontmatterByPath: Record<string, Record<string, unknown> | undefined>;
	markdownByPath: Record<string, string>;
	staleLinkDestByPath?: Record<string, string>;
	freshMarkdownByPath?: Record<string, string>;
	missingAfterSnapshotPaths?: string[];
	replaceAfterSnapshotPaths?: string[];
	cachedReadErrorPaths?: string[];
	uncachedPaths?: string[];
}) {
	const filesByPath = new Map(
		Object.keys(params.markdownByPath).map((path) => [path, createFile(path)] as const),
	);
	const trashCalls: string[] = [];
	const modifyCalls: string[] = [];
	const cachedReadCalls: string[] = [];
	const freshReadCalls: string[] = [];
	const snapshottedPaths = new Set<string>();
	const missingAfterSnapshotPaths = new Set(params.missingAfterSnapshotPaths ?? []);
	const replaceAfterSnapshotPaths = new Set(params.replaceAfterSnapshotPaths ?? []);
	const cachedReadErrorPaths = new Set(params.cachedReadErrorPaths ?? []);
	const uncachedPaths = new Set(params.uncachedPaths ?? []);
	const replacementFilesByPath = new Map<string, MockFile>();

	const resolveByLinkPath = (linkPath: string): MockFile | null => {
		const stalePath = params.staleLinkDestByPath?.[linkPath];
		if (stalePath) return createFile(stalePath);
		const direct = filesByPath.get(linkPath);
		if (direct) return direct;
		if (!linkPath.endsWith('.md')) {
			return filesByPath.get(`${linkPath}.md`) ?? null;
		}
		return null;
	};

	const app = {
		vault: {
			getMarkdownFiles: () => Array.from(filesByPath.values()),
			getAbstractFileByPath: (path: string) => {
				if (missingAfterSnapshotPaths.has(path) && snapshottedPaths.has(path)) return null;
				if (replaceAfterSnapshotPaths.has(path) && snapshottedPaths.has(path)) {
					const replacement = replacementFilesByPath.get(path) ?? createFile(path);
					replacementFilesByPath.set(path, replacement);
					return replacement;
				}
				return filesByPath.get(path) ?? null;
			},
			cachedRead: (file: MockFile) => {
				cachedReadCalls.push(file.path);
				if (cachedReadErrorPaths.has(file.path)) {
					return Promise.reject(new Error(`Read failed: ${file.path}`));
				}
				snapshottedPaths.add(file.path);
				return Promise.resolve(params.markdownByPath[file.path] ?? '');
			},
			read: (file: MockFile) => {
				freshReadCalls.push(file.path);
				const markdown =
					params.freshMarkdownByPath?.[file.path] ?? params.markdownByPath[file.path] ?? '';
				params.markdownByPath[file.path] = markdown;
				return Promise.resolve(markdown);
			},
			modify: (file: MockFile, data: string) => {
				params.markdownByPath[file.path] = data;
				modifyCalls.push(file.path);
				return Promise.resolve();
			},
		},
		metadataCache: {
			getFileCache: (file: MockFile) =>
				uncachedPaths.has(file.path)
					? null
					: {
							frontmatter: params.frontmatterByPath[file.path],
						},
			getFirstLinkpathDest: (linkPath: string) => resolveByLinkPath(linkPath),
		},
		fileManager: {
			processFrontMatter: (
				file: MockFile,
				updater: (frontmatter: Record<string, unknown>) => void,
			) => {
				const next = params.frontmatterByPath[file.path] ?? {};
				params.frontmatterByPath[file.path] = next;
				updater(next);
				return Promise.resolve();
			},
			trashFile: (file: MockFile) => {
				trashCalls.push(file.path);
				filesByPath.delete(file.path);
				delete params.markdownByPath[file.path];
				delete params.frontmatterByPath[file.path];
				return Promise.resolve();
			},
		},
	};

	return { app, trashCalls, modifyCalls, cachedReadCalls, freshReadCalls };
}

void test('unlinkFirstInlineLinkTitle replaces the primary card link with display text', () => {
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[[Cards/Task|Task label]]\nkept body', createFile('Cards/Task.md')),
		'Task label\nkept body',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[[Cards/Task]]', createFile('Cards/Task.md')),
		'Task',
	);
});

void test('cleanupMissingTimelinkEventProperties deletes property-less event and empty linked note while clearing board link', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Broken.md]]"`, '---', ''].join('\n'),
		'Events/Broken.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Broken.md]]' },
		'Events/Broken.md': undefined,
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.deepEqual(result, {
		brokenEventLinks: 1,
		eventsDeleted: 1,
		cardNotesDeleted: 1,
		cardEventLinksRemoved: 0,
		kanbanCardLinksCleared: 1,
		kanbanBoardsUpdated: 1,
	});
	assert.deepEqual([...trashCalls].sort(), ['Cards/Task.md', 'Events/Broken.md']);
	assert.deepEqual(modifyCalls, ['Boards/Main.md']);
	assert.match(markdownByPath['Boards/Main.md'], /- \[ \] Task\n/);
	assert.strictEqual(/\[\[Cards\/Task/.test(markdownByPath['Boards/Main.md']), false);
});

void test('cleanupMissingTimelinkEventProperties keeps nonempty linked note and removes its broken event link', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]\n  keep this detail'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Broken.md]]"`,
			'---',
			'',
			'# Saved note',
		].join('\n'),
		'Events/Broken.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Broken.md]]' },
		'Events/Broken.md': undefined,
	};
	const { app, trashCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.eventsDeleted, 1);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, ['Events/Broken.md']);
	assert.strictEqual(frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY], undefined);
	assert.strictEqual(
		markdownByPath['Boards/Main.md'].includes('- [ ] [[Cards/Task|Task]]\n  keep this detail\n'),
		true,
	);
});

void test('cleanupMissingTimelinkEventProperties preserves card notes with user frontmatter', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`,
			'tags: [important]',
			'---',
			'',
		].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': {
			[TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]',
			tags: ['important'],
		},
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.deepEqual(frontmatterByPath['Cards/Task.md']?.tags, ['important']);
	assert.strictEqual(frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY], undefined);
});

void test('cleanupMissingTimelinkEventProperties preserves nonempty property-less event notes', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/User Note.md]]"`,
			'---',
			'',
			'# Card note',
		].join('\n'),
		'Events/User Note.md': '# User content\n',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/User Note.md]]' },
		'Events/User Note.md': undefined,
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 1);
	assert.strictEqual(result.eventsDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(markdownByPath['Events/User Note.md'], '# User content\n');
	assert.strictEqual(frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY], undefined);
});

void test('cleanupMissingTimelinkEventProperties ignores stale metadata links after deleting calendar event', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]\n  keep this detail'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Broken.md]]"`,
			'---',
			'',
			'# Saved note',
		].join('\n'),
		'Events/Broken.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Broken.md]]' },
		'Events/Broken.md': undefined,
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		staleLinkDestByPath: { 'Events/Broken.md': 'Events/Broken.md' },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.eventsDeleted, 1);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, ['Events/Broken.md']);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY], undefined);
});

void test('cleanupMissingTimelinkEventProperties deletes only empty board notes whose event target is missing', async () => {
	const markdownByPath = {
		'Boards/Main.md':
			[
				'---',
				'kanban-plugin: board',
				'---',
				'',
				'## Todo',
				'',
				'- [ ] [[Cards/Empty Task|Empty task]]',
				'- [ ] [[Cards/Saved Task|Saved task]]',
			].join('\n') + '\n',
		'Cards/Empty Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Missing Empty.md]]"`,
			'---',
			'',
		].join('\n'),
		'Cards/Saved Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Missing Saved.md]]"`,
			'---',
			'',
			'keep this note',
		].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Empty Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing Empty.md]]' },
		'Cards/Saved Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing Saved.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.deepEqual(result, {
		brokenEventLinks: 2,
		eventsDeleted: 0,
		cardNotesDeleted: 1,
		cardEventLinksRemoved: 1,
		kanbanCardLinksCleared: 1,
		kanbanBoardsUpdated: 1,
	});
	assert.deepEqual(trashCalls, ['Cards/Empty Task.md']);
	assert.deepEqual(modifyCalls, ['Boards/Main.md']);
	assert.match(markdownByPath['Boards/Main.md'], /- \[ \] Empty task\n/);
	assert.match(markdownByPath['Boards/Main.md'], /\[\[Cards\/Saved Task\|Saved task\]\]/);
	assert.strictEqual(frontmatterByPath['Cards/Saved Task.md']?.[TIMELINK_EVENT_KEY], undefined);
});

void test('cleanupMissingTimelinkEventProperties skips linked events that still have properties', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Good.md]]"`, '---', ''].join('\n'),
		'Events/Good.md': ['---', 'title: Task', 'date: 2026-05-19', '---', ''].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Good.md]]' },
		'Events/Good.md': { title: 'Task', date: '2026-05-19' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.match(markdownByPath['Boards/Main.md'], /\[\[Cards\/Task\|Task\]\]/);
});

void test('cleanupMissingTimelinkEventProperties preserves unlinked property-less notes', async () => {
	const markdownByPath = {
		'Custom-Calendar/Broken.md': '2026-05-19 broken event\n',
		'Other/Broken.md': 'not a calendar event\n',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Custom-Calendar/Broken.md': undefined,
		'Other/Broken.md': undefined,
	};
	const { app, trashCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.strictEqual(result.eventsDeleted, 0);
	assert.deepEqual(trashCalls, []);
});

void test('cleanupMissingTimelinkEventProperties preserves a card note edited after discovery', async () => {
	const initialCardMarkdown = [
		'---',
		`${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`,
		'---',
		'',
	].join('\n');
	const editedCardMarkdown = `${initialCardMarkdown}\n# User edit\n`;
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': initialCardMarkdown,
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		freshMarkdownByPath: { 'Cards/Task.md': editedCardMarkdown },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 1);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 0);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(markdownByPath['Cards/Task.md'], editedCardMarkdown);
	assert.strictEqual(
		frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY],
		'[[Events/Missing.md]]',
	);
});

void test('cleanupMissingTimelinkEventProperties preserves a freshly relinked empty card note', async () => {
	const initialCardMarkdown = [
		'---',
		`${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`,
		'---',
		'',
	].join('\n');
	const relinkedCardMarkdown = [
		'---',
		`${TIMELINK_EVENT_KEY}: "[[Events/New.md]]"`,
		'---',
		'',
	].join('\n');
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': initialCardMarkdown,
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		freshMarkdownByPath: { 'Cards/Task.md': relinkedCardMarkdown },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 0);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(markdownByPath['Cards/Task.md'], relinkedCardMarkdown);
});

void test('cleanupMissingTimelinkEventProperties does not delete a card path removed after discovery', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		missingAfterSnapshotPaths: ['Cards/Task.md'],
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 0);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
});

void test('cleanupMissingTimelinkEventProperties rechecks immediately before trashing a card note', async () => {
	const initialCardMarkdown = [
		'---',
		`${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`,
		'---',
		'',
	].join('\n');
	const lastMomentEdit = `${initialCardMarkdown}\nkeep this last-moment edit\n`;
	const markdownByPath: Record<string, string> = {
		'Boards/Main.md': [
			'---',
			'kanban-plugin: board',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] [[Cards/TaskA|Task A]]',
			'- [ ] [[Cards/TaskB|Task B]]',
			'',
		].join('\n'),
		'Cards/TaskA.md': initialCardMarkdown,
		'Cards/TaskB.md': initialCardMarkdown,
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/TaskA.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
		'Cards/TaskB.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
	});
	const originalTrashFile = app.fileManager.trashFile;
	app.fileManager.trashFile = async (file: MockFile) => {
		await originalTrashFile(file);
		if (file.path === 'Cards/TaskA.md') {
			markdownByPath['Cards/TaskB.md'] = lastMomentEdit;
		}
	};

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 1);
	assert.strictEqual(result.kanbanCardLinksCleared, 1);
	assert.deepEqual(trashCalls, ['Cards/TaskA.md']);
	assert.deepEqual(modifyCalls, ['Boards/Main.md']);
	assert.strictEqual(markdownByPath['Cards/TaskB.md'], lastMomentEdit);
	assert.include(markdownByPath['Boards/Main.md'] ?? '', '- [ ] Task A');
	assert.include(markdownByPath['Boards/Main.md'] ?? '', '[[Cards/TaskB|Task B]]');
});

void test('cleanupMissingTimelinkEventProperties preserves an event note edited after discovery', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Broken.md]]"`,
			'---',
			'',
			'# Saved card note',
		].join('\n'),
		'Events/Broken.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Broken.md]]' },
		'Events/Broken.md': undefined,
	};
	const { app, trashCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		freshMarkdownByPath: { 'Events/Broken.md': '# Last-moment event edit\n' },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.eventsDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.deepEqual(trashCalls, []);
	assert.strictEqual(markdownByPath['Events/Broken.md'], '# Last-moment event edit\n');
});

void test('cleanupMissingTimelinkEventProperties does not trash a replacement at an event path', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[[Events/Broken.md]]"`,
			'---',
			'',
			'# Saved card note',
		].join('\n'),
		'Events/Broken.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Broken.md]]' },
		'Events/Broken.md': undefined,
	};
	const { app, trashCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		replaceAfterSnapshotPaths: ['Events/Broken.md'],
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.eventsDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 1);
	assert.deepEqual(trashCalls, []);
});

void test('cleanupMissingTimelinkEventProperties does not overwrite a board edited after discovery', async () => {
	const initialBoardMarkdown = createBoardMarkdown('[[Cards/Task|Task]]');
	const editedBoardMarkdown = `${initialBoardMarkdown}\n## User edit\n`;
	const markdownByPath = {
		'Boards/Main.md': initialBoardMarkdown,
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		freshMarkdownByPath: { 'Boards/Main.md': editedBoardMarkdown },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 1);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(markdownByPath['Boards/Main.md'], editedBoardMarkdown);
});

void test('cleanupMissingTimelinkEventProperties preserves a nonempty card note relinked after discovery', async () => {
	const initialCardMarkdown = [
		'---',
		`${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`,
		'---',
		'',
		'# Saved note',
	].join('\n');
	const relinkedCardMarkdown = initialCardMarkdown.replace('Events/Missing.md', 'Events/New.md');
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': initialCardMarkdown,
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		freshMarkdownByPath: { 'Cards/Task.md': relinkedCardMarkdown },
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardEventLinksRemoved, 0);
	assert.strictEqual(markdownByPath['Cards/Task.md'], relinkedCardMarkdown);
	assert.strictEqual(
		frontmatterByPath['Cards/Task.md']?.[TIMELINK_EVENT_KEY],
		'[[Events/Missing.md]]',
	);
});

void test('cleanupMissingTimelinkEventProperties ignores a stale cached board marker', async () => {
	const ordinaryMarkdown = [
		'---',
		'title: Ordinary note',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] [[Cards/Task|Task]]',
	].join('\n');
	const markdownByPath = {
		'Notes/Ordinary.md': ordinaryMarkdown,
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Notes/Ordinary.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(markdownByPath['Notes/Ordinary.md'], ordinaryMarkdown);
});

void test('cleanupMissingTimelinkEventProperties does not hijack unrelated empty note by basename when path-qualified event is missing', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Meeting.md]]"`, '---', ''].join(
			'\n',
		),
		'Scratch/Meeting.md': '',
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Meeting.md]]' },
		'Scratch/Meeting.md': undefined,
	};
	const { app, trashCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.eventsDeleted, 0);
	assert.strictEqual(result.cardNotesDeleted, 1);
	assert.deepEqual(trashCalls, ['Cards/Task.md']);
	assert.strictEqual(markdownByPath['Scratch/Meeting.md'], '');
});

void test('unlinkFirstInlineLinkTitle unlinks only the first non-embed link and preserves secondary links and embeds', () => {
	const cardFile = createFile('Cards/Task.md');
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[[Cards/Task|Task]] ([docs](https://example.com))', cardFile),
		'Task ([docs](https://example.com))',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('![[Banner.png]] [[Cards/Task|Task]]', cardFile),
		'![[Banner.png]] Task',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[Custom](Cards/Task.md) [[Ref]]', cardFile),
		'Custom [[Ref]]',
	);
});

void test('cleanupMissingTimelinkEventProperties aborts cleanly and unsubscribes resolved listener', async () => {
	vi.stubGlobal('window', {
		setTimeout,
		clearTimeout,
	});
	let resolvedListeners = 0;
	let offrefCalls = 0;
	const controller = new AbortController();
	const { app, modifyCalls, trashCalls } = createMockApp({
		frontmatterByPath: {
			'Boards/Main.md': { 'kanban-plugin': 'board' },
		},
		markdownByPath: {
			'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		},
	});
	const metadataCacheWithResolved = app.metadataCache as typeof app.metadataCache & {
		initialized?: boolean;
		on?: (name: string, cb: () => void) => { cb: () => void };
		offref?: (ref: { cb: () => void }) => void;
	};
	metadataCacheWithResolved.initialized = false;
	metadataCacheWithResolved.on = (_name, cb) => {
		resolvedListeners += 1;
		return { cb };
	};
	metadataCacheWithResolved.offref = () => {
		offrefCalls += 1;
	};

	const pending = cleanupMissingTimelinkEventProperties(app as never, {
		signal: controller.signal,
	});
	assert.strictEqual(resolvedListeners, 1);
	assert.strictEqual(offrefCalls, 0);

	controller.abort();
	const result = await pending;

	assert.strictEqual(offrefCalls, 1);
	assert.deepEqual(modifyCalls, []);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(result, {
		brokenEventLinks: 0,
		eventsDeleted: 0,
		cardNotesDeleted: 0,
		cardEventLinksRemoved: 0,
		kanbanCardLinksCleared: 0,
		kanbanBoardsUpdated: 0,
	});
});

void test('cleanupMissingTimelinkEventProperties unsubscribes once when resolved fires synchronously and supports off fallback', async () => {
	vi.stubGlobal('window', {
		setTimeout,
		clearTimeout,
	});
	let offrefCalls = 0;
	let offCalls = 0;
	const syncApp = createMockApp({
		frontmatterByPath: { 'Boards/Main.md': { 'kanban-plugin': 'board' } },
		markdownByPath: { 'Boards/Main.md': createBoardMarkdown('Plain task') },
	});
	const syncCache = syncApp.app.metadataCache as typeof syncApp.app.metadataCache & {
		initialized?: boolean;
		on?: (name: string, cb: () => void) => { cb: () => void };
		offref?: (ref: { cb: () => void }) => void;
		off?: (name: string, cb: () => void) => void;
	};
	syncCache.initialized = false;
	syncCache.on = (_name, cb) => {
		cb();
		return { cb };
	};
	syncCache.offref = () => {
		offrefCalls += 1;
	};
	syncCache.off = () => {
		offCalls += 1;
	};

	await runCleanup(syncApp.app as never);
	assert.strictEqual(offrefCalls, 1);
	assert.strictEqual(offCalls, 0);

	let fallbackOffCalls = 0;
	const offApp = createMockApp({
		frontmatterByPath: { 'Boards/Main.md': { 'kanban-plugin': 'board' } },
		markdownByPath: { 'Boards/Main.md': createBoardMarkdown('Plain task') },
	});
	const offCache = offApp.app.metadataCache as typeof offApp.app.metadataCache & {
		initialized?: boolean;
		on?: (name: string, cb: () => void) => { cb: () => void };
		off?: (name: string, cb: () => void) => void;
	};
	offCache.initialized = false;
	offCache.on = (_name, cb) => {
		queueMicrotask(cb);
		return { cb };
	};
	offCache.off = () => {
		fallbackOffCalls += 1;
	};

	await runCleanup(offApp.app as never);
	assert.strictEqual(fallbackOffCalls, 1);
});

void test('cleanupMissingTimelinkEventProperties skips destructive cleanup when metadataCache never resolves before timeout', async () => {
	vi.stubGlobal('window', {
		setTimeout,
		clearTimeout,
	});
	let offrefCalls = 0;
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Standup.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Standup.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });
	const cache = app.metadataCache as typeof app.metadataCache & {
		initialized?: boolean;
		on?: (name: string, cb: () => void) => { cb: () => void };
		offref?: (ref: { cb: () => void }) => void;
	};
	cache.initialized = false;
	cache.on = (_name, cb) => ({ cb });
	cache.offref = () => {
		offrefCalls += 1;
	};

	const result = await cleanupMissingTimelinkEventProperties(app as never, {
		resolveTimeoutMs: 15,
	});

	assert.strictEqual(offrefCalls, 1);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.deepEqual(result, {
		brokenEventLinks: 0,
		eventsDeleted: 0,
		cardNotesDeleted: 0,
		cardEventLinksRemoved: 0,
		kanbanCardLinksCleared: 0,
		kanbanBoardsUpdated: 0,
	});
});

void test('cleanupMissingTimelinkEventProperties runs immediately when plugin metadataCacheResolved is true and resolves relative event links', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[Standup](../Events/Standup.md)"`,
			'---',
			'',
		].join('\n'),
		'Events/Standup.md': ['---', 'title: Standup', 'date: 2026-05-01', '---', ''].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[Standup](../Events/Standup.md)' },
		'Events/Standup.md': { title: 'Standup', date: '2026-05-01' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });
	const cache = app.metadataCache as typeof app.metadataCache & {
		on?: () => { cb: () => void };
	};
	cache.on = () => {
		throw new Error('should not register resolved listener when metadataCacheResolved is true');
	};
	const originalGetDest = app.metadataCache.getFirstLinkpathDest;
	app.metadataCache.getFirstLinkpathDest = (linkPath: string) =>
		linkPath.startsWith('../') ? null : originalGetDest(linkPath);

	const result = await cleanupMissingTimelinkEventProperties(app as never, {
		metadataCacheResolved: true,
	});

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
});

void test('cleanupMissingTimelinkEventProperties skips cachedRead on cached ordinary notes and reads disposable card once', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
		'Notes/PlainWithoutFrontmatter.md': 'Just plain prose note.',
		'Notes/OrdinaryFrontmatter.md': ['---', 'title: Daily', '---', '', 'Body'].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
		'Notes/PlainWithoutFrontmatter.md': undefined,
		'Notes/OrdinaryFrontmatter.md': { title: 'Daily' },
	};
	const { app, trashCalls, cachedReadCalls, freshReadCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 1);
	assert.deepEqual(trashCalls, ['Cards/Task.md']);
	assert.strictEqual(cachedReadCalls.includes('Notes/PlainWithoutFrontmatter.md'), false);
	assert.strictEqual(cachedReadCalls.includes('Notes/OrdinaryFrontmatter.md'), false);
	assert.deepEqual(freshReadCalls, ['Cards/Task.md', 'Boards/Main.md']);
});

void test('cleanupMissingTimelinkEventProperties continues when reading an uncached note throws', async () => {
	const markdownByPath = {
		'Notes/Unreadable.md': 'cannot read',
		'Boards/Main.md': createBoardMarkdown('[[Cards/Task|Task]]'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
		uncachedPaths: ['Notes/Unreadable.md'],
		cachedReadErrorPaths: ['Notes/Unreadable.md'],
	});

	const originalConsoleError = console.error;
	console.error = () => undefined;
	try {
		const result = await runCleanup(app as never);
		assert.strictEqual(result.cardNotesDeleted, 1);
		assert.deepEqual(trashCalls, ['Cards/Task.md']);
	} finally {
		console.error = originalConsoleError;
	}
});

void test('unlinkFirstInlineLinkTitle unlinks parenthesized, angle-bracketed, and escaped markdown links cleanly', () => {
	const cardFile = createFile('Cards/Task (2).md');
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[Task](Cards/Task%20(2).md) suffix', cardFile),
		'Task suffix',
	);
	assert.strictEqual(unlinkFirstInlineLinkTitle('[Task](<Cards/Task (2).md>)', cardFile), 'Task');
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[docs](https://example.com) [Task](Cards/Task (2).md)', cardFile),
		'[docs](https://example.com) Task',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[Fix path C:\\\\](Cards/Task.md)', createFile('Cards/Task.md')),
		'Fix path C:\\',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle(
			'[[Cards/Task.md|Task \\[\\[sub\\]\\]]]',
			createFile('Cards/Task.md'),
		),
		'Task [[sub]]',
	);
	assert.strictEqual(
		unlinkFirstInlineLinkTitle('[[Cards/Task.md|Task [1] done]]', createFile('Cards/Task.md')),
		'Task [1] done',
	);
});

void test('cleanupMissingTimelinkEventProperties preserves valid markdown links whose filenames contain parentheses', async () => {
	const markdownByPath = {
		'Boards/Main.md': createBoardMarkdown('[Task](Cards/Task%20(2).md)'),
		'Cards/Task (2).md': [
			'---',
			`${TIMELINK_EVENT_KEY}: "[Standup](Events/2026-05-01%20Standup%20(2).md)"`,
			'---',
			'',
		].join('\n'),
		'Events/2026-05-01 Standup (2).md': [
			'---',
			'title: Standup',
			'date: 2026-05-01',
			'---',
			'',
		].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Task (2).md': {
			[TIMELINK_EVENT_KEY]: '[Standup](Events/2026-05-01%20Standup%20(2).md)',
		},
		'Events/2026-05-01 Standup (2).md': {
			title: 'Standup',
			date: '2026-05-01',
		},
	};
	const { app, trashCalls, modifyCalls } = createMockApp({ frontmatterByPath, markdownByPath });

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
});

void test('cleanupMissingTimelinkEventProperties re-verifies stale cached broken card links against live disk before modifying or trashing', async () => {
	const markdownByPath = {
		'Boards/Main.md': [
			'---',
			'kanban-plugin: board',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] [[Cards/Updated.md|Updated]]',
			'- [ ] [[Cards/Cleared.md|Cleared]]',
		].join('\n'),
		'Cards/Updated.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Valid.md]]"`, '---', ''].join(
			'\n',
		),
		'Cards/Cleared.md': '',
		'Events/Valid.md': ['---', 'title: Valid', 'date: 2026-05-01', '---', ''].join('\n'),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Main.md': { 'kanban-plugin': 'board' },
		'Cards/Updated.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
		'Cards/Cleared.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
		'Events/Valid.md': { title: 'Valid', date: '2026-05-01' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.brokenEventLinks, 0);
	assert.strictEqual(result.cardNotesDeleted, 0);
	assert.strictEqual(result.cardEventLinksRemoved, 0);
	assert.strictEqual(result.kanbanCardLinksCleared, 0);
	assert.deepEqual(trashCalls, []);
	assert.deepEqual(modifyCalls, []);
	assert.strictEqual(
		frontmatterByPath['Cards/Updated.md']?.[TIMELINK_EVENT_KEY],
		'[[Events/Missing.md]]',
	);
});

void test('cleanupMissingTimelinkEventProperties recognizes cached boards with trimmed whitespace around kanban-plugin marker', async () => {
	const markdownByPath = {
		'Boards/Trimmed.md': [
			'---',
			'kanban-plugin: " board "',
			'---',
			'',
			'## Todo',
			'',
			'- [ ] [[Cards/Task.md|Task]]',
		].join('\n'),
		'Cards/Task.md': ['---', `${TIMELINK_EVENT_KEY}: "[[Events/Missing.md]]"`, '---', ''].join(
			'\n',
		),
	};
	const frontmatterByPath: Record<string, Record<string, unknown> | undefined> = {
		'Boards/Trimmed.md': { 'kanban-plugin': ' board ' },
		'Cards/Task.md': { [TIMELINK_EVENT_KEY]: '[[Events/Missing.md]]' },
	};
	const { app, trashCalls, modifyCalls } = createMockApp({
		frontmatterByPath,
		markdownByPath,
	});

	const result = await runCleanup(app as never);

	assert.strictEqual(result.cardNotesDeleted, 1);
	assert.strictEqual(result.kanbanCardLinksCleared, 1);
	assert.deepEqual(trashCalls, ['Cards/Task.md']);
	assert.deepEqual(modifyCalls, ['Boards/Trimmed.md']);
});

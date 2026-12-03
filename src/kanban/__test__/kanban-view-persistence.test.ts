import type { KanbanViewServiceContext } from '../services/board-mutations.ts';
import { removeCard } from '../services/board-operations.ts';
import { KanbanView } from '../view.tsx';
import { TFile, WorkspaceLeaf } from 'obsidian';
import { assert, test } from 'vitest';

const createBoardFile = (path: string): TFile => {
	const file = new TFile();
	file.path = path;
	file.basename = path.split('/').at(-1)?.replace(/\.md$/i, '') ?? '';
	return file;
};

const createDeferred = <T>() => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
};

const createActionEl = () => ({
	parentElement: null,
	setAttribute: () => undefined,
	remove: () => undefined,
	querySelector: () => null,
	appendChild: () => undefined,
	ownerDocument: {
		createElement: () => ({
			className: '',
			setCssProps: () => undefined,
		}),
	},
	classList: {
		add: () => undefined,
		remove: () => undefined,
	},
	style: {
		setProperty: () => undefined,
		removeProperty: () => undefined,
	},
});

const attachTestViewEnv = (view: KanbanView, app: unknown): void => {
	const testView = view as unknown as {
		app: unknown;
		containerEl: unknown;
		addAction: () => ReturnType<typeof createActionEl>;
	};
	testView.app = app;
	testView.containerEl = { querySelector: () => null };
	testView.addAction = () => createActionEl();
};

void test('KanbanView ignores stale syncDataFrontmatterColor read when active file changes mid-await', async () => {
	const boardFileA = createBoardFile('Boards/A.md');
	const boardFileB = createBoardFile('Boards/B.md');
	const markdownA = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Task A'].join(
		'\n',
	);
	const markdownB = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Task B'].join(
		'\n',
	);
	const updatedMarkdownA = [
		'---',
		'kanban-plugin: board',
		'kanban-color: "#224466"',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Task A',
	].join('\n');

	const pendingReadA = createDeferred<string>();
	const leaf = new WorkspaceLeaf();
	const view = new KanbanView(leaf, { app: {} as never });

	attachTestViewEnv(view, {
		vault: {
			read: (file: TFile) =>
				file.path === boardFileA.path ? pendingReadA.promise : Promise.resolve(markdownB),
		},
		metadataCache: {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		},
		fileManager: {
			processFrontMatter: () => Promise.resolve(),
		},
		workspace: {
			requestSaveLayout: () => undefined,
			getLeavesOfType: () => [],
		},
	});

	view.file = boardFileA;
	view.setViewData(markdownA, true);

	const colorPromise = view.applyBoardColorChange('#224466');
	await Promise.resolve();

	view.file = boardFileB;
	view.setViewData(markdownB, true);

	pendingReadA.resolve(updatedMarkdownA);
	await colorPromise;

	assert.strictEqual(view.getViewData(), markdownB);
	assert.strictEqual(view.board?.lanes[0]?.cards[0]?.title, 'Task B');
});

void test('KanbanView skips double serialization across persist and getViewData until board mutates again', async () => {
	const boardFile = createBoardFile('Boards/A.md');
	const rawAsteriskBoard = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'* [ ] Unnormalized bullet card',
	].join('\n');

	const leaf = new WorkspaceLeaf();
	const view = new KanbanView(leaf, { app: {} as never });

	attachTestViewEnv(view, {
		vault: {
			read: () => Promise.resolve(rawAsteriskBoard),
		},
		metadataCache: {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		},
		fileManager: {
			processFrontMatter: () => Promise.resolve(),
		},
		workspace: {
			requestSaveLayout: () => undefined,
			getLeavesOfType: () => [],
		},
	});

	view.file = boardFile;
	view.setViewData(rawAsteriskBoard, true);

	// Freshly loaded view preserves original formatting instead of re-serializing on read.
	assert.strictEqual(view.getViewData(), rawAsteriskBoard);

	const savedSnapshots: string[] = [];
	view.save = () => {
		savedSnapshots.push(view.getViewData());
		return Promise.resolve();
	};

	await view.updateBoardSettings({ 'show-board-color': false });

	assert.strictEqual(savedSnapshots.length, 1);
	assert.include(savedSnapshots[0] ?? '', '- [ ] Unnormalized bullet card');
	assert.include(savedSnapshots[0] ?? '', '{"show-board-color":false}');

	// Once saved, simulating an external change to view.data shows getViewData does not re-serialize until board mutates.
	view.data = 'SENTINEL_CACHED_DATA';
	assert.strictEqual(view.getViewData(), 'SENTINEL_CACHED_DATA');

	// Mutating the board object invalidates the serialized cache and triggers serialization on getViewData.
	assert.ok(view.board);
	const mutated = {
		lanes: view.board.lanes,
		settings: { ...view.board.settings, 'show-add-list': false },
	};
	view.board = mutated;
	view.data = savedSnapshots[0] ?? '';
	const nextSerialized = view.getViewData();
	assert.include(nextSerialized, '"show-add-list":false');
});

void test('KanbanView.removeExternalCard removes source card without re-entrant queue deadlock and keeps mutationQueue responsive', async () => {
	const boardFile = createBoardFile('Boards/Source.md');
	const initialMarkdown = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Todo',
		'',
		'- [ ] Task A',
		'- [ ] Task B',
	].join('\n');

	const leaf = new WorkspaceLeaf();
	const view = new KanbanView(leaf, { app: {} as never });

	attachTestViewEnv(view, {
		vault: {
			read: () => Promise.resolve(initialMarkdown),
		},
		metadataCache: {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		},
		fileManager: {
			processFrontMatter: () => Promise.resolve(),
		},
		workspace: {
			requestSaveLayout: () => undefined,
			getLeavesOfType: () => [],
		},
	});

	view.file = boardFile;
	view.setViewData(initialMarkdown, true);

	const savedSnapshots: string[] = [];
	view.save = () => {
		savedSnapshots.push(view.getViewData());
		return Promise.resolve();
	};

	const targetCard = view.board?.lanes[0]?.cards[0];
	assert.ok(targetCard);

	const removed = await view.removeExternalCard({
		sourceBoardPath: boardFile.path,
		cardId: targetCard.id,
		fromLaneTitle: 'Todo',
		fromIndex: 0,
		title: targetCard.title,
		blockId: targetCard.blockId,
		checked: targetCard.checked,
	});

	assert.strictEqual(removed, true);
	assert.deepEqual(
		view.board?.lanes[0]?.cards.map((card) => card.title),
		['Task B'],
	);
	assert.strictEqual(savedSnapshots.length, 1);
	assert.notInclude(savedSnapshots[0] ?? '', 'Task A');
	assert.include(savedSnapshots[0] ?? '', 'Task B');

	// Verify follow-up queued mutations on the same KanbanView still resolve after removeExternalCard.
	await view.updateBoardSettings({ 'show-board-color': false });
	assert.strictEqual(savedSnapshots.length, 2);
	assert.include(savedSnapshots[1] ?? '', '{"show-board-color":false}');
});

void test('KanbanView.removeExternalCard aborts cleanly without mutating when active file changes mid-queue', async () => {
	const boardFileA = createBoardFile('Boards/A.md');
	const boardFileB = createBoardFile('Boards/B.md');
	const markdownA = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Shared'].join(
		'\n',
	);
	const markdownB = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Shared'].join(
		'\n',
	);

	const leaf = new WorkspaceLeaf();
	const view = new KanbanView(leaf, { app: {} as never });
	const saveStarted = createDeferred<void>();
	const pendingSaveA = createDeferred<void>();
	let saveCount = 0;

	attachTestViewEnv(view, {
		vault: {
			read: (file: TFile) => Promise.resolve(file.path === boardFileA.path ? markdownA : markdownB),
		},
		metadataCache: {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		},
		fileManager: {
			processFrontMatter: () => Promise.resolve(),
		},
		workspace: {
			requestSaveLayout: () => undefined,
			getLeavesOfType: () => [],
		},
	});

	view.file = boardFileA;
	view.setViewData(markdownA, true);
	view.save = () => {
		saveCount += 1;
		saveStarted.resolve(undefined);
		return saveCount === 1 ? pendingSaveA.promise : Promise.resolve();
	};

	const cardA = view.board?.lanes[0]?.cards[0];
	assert.ok(cardA);

	const queuedSettingsPromise = view.updateBoardSettings({ 'show-board-color': false });
	await saveStarted.promise;

	const externalRemovePromise = view.removeExternalCard({
		sourceBoardPath: boardFileA.path,
		cardId: cardA.id,
		fromLaneTitle: 'Todo',
		fromIndex: 0,
		title: cardA.title,
		blockId: cardA.blockId,
		checked: cardA.checked,
	});

	view.file = boardFileB;
	view.setViewData(markdownB, true);
	pendingSaveA.resolve(undefined);

	await queuedSettingsPromise;
	const removed = await externalRemovePromise;

	assert.strictEqual(removed, false);
	assert.strictEqual(saveCount, 1);
	assert.deepEqual(
		view.board?.lanes[0]?.cards.map((card) => card.title),
		['Shared'],
	);
});

void test('KanbanView queued settings, color, and card mutations abort cleanly when active file switches mid-queue', async () => {
	const boardFileA = createBoardFile('Boards/A.md');
	const boardFileB = createBoardFile('Boards/B.md');
	const markdownA = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Card A'].join(
		'\n',
	);
	const markdownB = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Card B'].join(
		'\n',
	);

	const leaf = new WorkspaceLeaf();
	const view = new KanbanView(leaf, { app: {} as never });
	const saveStarted = createDeferred<void>();
	const pendingSaveA = createDeferred<void>();
	const savedSnapshots: string[] = [];
	const frontmatterCalls: string[] = [];

	attachTestViewEnv(view, {
		vault: {
			read: (file: TFile) => Promise.resolve(file.path === boardFileA.path ? markdownA : markdownB),
		},
		metadataCache: {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		},
		fileManager: {
			processFrontMatter: (file: TFile) => {
				frontmatterCalls.push(file.path);
				return Promise.resolve();
			},
		},
		workspace: {
			requestSaveLayout: () => undefined,
			getLeavesOfType: () => [],
		},
	});

	view.file = boardFileA;
	view.setViewData(markdownA, true);
	view.save = () => {
		savedSnapshots.push(view.getViewData());
		saveStarted.resolve(undefined);
		return savedSnapshots.length === 1 ? pendingSaveA.promise : Promise.resolve();
	};

	const serviceContext = (
		view as unknown as { getServiceContext: () => KanbanViewServiceContext }
	).getServiceContext();
	const cardInA = view.board?.lanes[0]?.cards[0];
	assert.ok(cardInA);

	const firstSave = serviceContext.applyBoardMutation((nextBoard) => ({
		...nextBoard,
		settings: { ...nextBoard.settings, 'show-add-list': false },
	}));
	await saveStarted.promise;

	const queuedSettings = view.updateBoardSettings({ 'show-board-color': false });
	const queuedColor = view.applyBoardColorChange('#224466');
	const queuedRemove = serviceContext.applyBoardMutation((nextBoard) =>
		removeCard(nextBoard, cardInA.id),
	);

	// Switch leaf to Board B (which shares positional card ID card-0-0) before queued tasks run.
	view.file = boardFileB;
	view.setViewData(markdownB, true);
	pendingSaveA.resolve(undefined);

	assert.strictEqual(await firstSave, false);
	await queuedSettings;
	await queuedColor;
	const removeResult = await queuedRemove;

	assert.strictEqual(removeResult, false);
	assert.strictEqual(savedSnapshots.length, 1);
	assert.deepEqual(frontmatterCalls, []);
	assert.deepEqual(
		view.board?.lanes[0]?.cards.map((card) => card.title),
		['Card B'],
	);
	assert.strictEqual(view.getViewData(), markdownB);
});

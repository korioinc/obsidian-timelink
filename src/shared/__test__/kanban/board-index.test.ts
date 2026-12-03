import {
	collectKanbanBoardEntries,
	getFolderDepth,
	isAbstractFileWithinDepth,
	isPathWithinDepth,
	type KanbanIndexApp,
	type KanbanIndexFile,
} from '../../kanban/board-index.ts';
import { afterEach, assert, test, vi } from 'vitest';

afterEach(() => {
	vi.restoreAllMocks();
});

const createFile = (
	path: string,
	options: { extension?: string; parentPath?: string | null } = {},
): KanbanIndexFile => {
	const name = path.split('/').pop() ?? path;
	const basename = name.replace(/\.(?:md|kanban)$/i, '');
	const extMatch = /\.([^.]+)$/.exec(name);
	return {
		path,
		basename,
		extension: options.extension ?? extMatch?.[1] ?? 'md',
		parent: options.parentPath !== undefined ? { path: options.parentPath } : null,
		stat: { mtime: 10 },
	};
};

void test('collectKanbanBoardEntries discovers .kanban files via vault.getFiles and isolates read failures', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);

	const kanbanExtBoard = createFile('boards/Roadmap.kanban');
	const unreadableBoard = createFile('boards/Broken.md');
	const rootSlashBoard = createFile('RootBoard.md', { parentPath: '/' });
	const imageFile = createFile('assets/pic.png', { extension: 'png' });

	const app: KanbanIndexApp = {
		vault: {
			getFiles: () => [kanbanExtBoard, unreadableBoard, rootSlashBoard, imageFile],
			getMarkdownFiles: () => [unreadableBoard, rootSlashBoard],
			cachedRead: (file) => {
				if (file.path === unreadableBoard.path) {
					return Promise.reject(new Error('disk error'));
				}
				return Promise.resolve('---\nkanban-plugin: board\nkanban-color: "#112233"\n---\n');
			},
		},
		metadataCache: {
			getFileCache: (file) =>
				file.path === kanbanExtBoard.path ? { frontmatter: { 'kanban-plugin': 'board' } } : null,
		},
	};

	const entries = await collectKanbanBoardEntries(app, 2);
	assert.deepEqual(entries.map((entry) => entry.path).sort(), [
		'RootBoard.md',
		'boards/Roadmap.kanban',
	]);
	assert.strictEqual(getFolderDepth('/'), 0);
	assert.strictEqual(isAbstractFileWithinDepth(rootSlashBoard, 0), true);
});

void test('getFolderDepth, isAbstractFileWithinDepth, and isPathWithinDepth handle nested and detached paths', () => {
	assert.strictEqual(getFolderDepth(''), 0);
	assert.strictEqual(getFolderDepth('  '), 0);
	assert.strictEqual(getFolderDepth('/'), 0);
	assert.strictEqual(getFolderDepth('kanban'), 1);
	assert.strictEqual(getFolderDepth('projects/kanban/weekly'), 3);

	assert.strictEqual(
		isAbstractFileWithinDepth({ path: 'board.md', basename: 'board', parent: null }, 0),
		true,
	);
	assert.strictEqual(
		isAbstractFileWithinDepth({ path: 'a/b/c/note.md', basename: 'note', parent: null }, 1),
		false,
	);
	assert.strictEqual(
		isAbstractFileWithinDepth({ path: 'board.md', basename: 'board', parent: { path: '' } }, 0),
		true,
	);
	assert.strictEqual(
		isAbstractFileWithinDepth(
			{ path: 'kanban/board.md', basename: 'board', parent: { path: 'kanban' } },
			1,
		),
		true,
	);
	assert.strictEqual(
		isAbstractFileWithinDepth(
			{ path: 'kanban/deep/board.md', basename: 'board', parent: { path: 'kanban/deep' } },
			1,
		),
		false,
	);

	assert.strictEqual(isPathWithinDepth('board.md', 0), true);
	assert.strictEqual(isPathWithinDepth('kanban/board.md', 1), true);
	assert.strictEqual(isPathWithinDepth('kanban/deep/board.md', 1), false);
	assert.strictEqual(isPathWithinDepth('', 1), false);
	assert.strictEqual(isPathWithinDepth(undefined, 1), false);
});

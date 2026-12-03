import {
	buildCardTitleWithPrimaryLink,
	ensureCardTextFile,
	splitCardTitle,
} from '../services/card-link-resolver.ts';
import { assert, test } from 'vitest';

void test('splitCardTitle splits first line and preserves remaining body', () => {
	const parts = splitCardTitle('[[Task]]\r\nline1\nline2');
	assert.strictEqual(parts.titleLine, '[[Task]]');
	assert.strictEqual(parts.rest, 'line1\nline2');
});

void test('buildCardTitleWithPrimaryLink replaces only title line', () => {
	const next = buildCardTitleWithPrimaryLink('[[new-link]]', 'Old title\n\nbody line');
	assert.strictEqual(next, '[[new-link]]\nbody line');
});

void test('ensureCardTextFile strips wikilink subpath syntax characters (#, ^) alongside OS chars', async () => {
	const createdPaths: string[] = [];
	const app = {
		fileManager: {
			getNewFileParent: () => ({ path: 'Cards' }),
		},
		vault: {
			getAbstractFileByPath: () => null,
			create: (path: string) => {
				createdPaths.push(path);
				return Promise.resolve({ path });
			},
		},
	};

	const created = await ensureCardTextFile(app as never, 'Boards/Main.md', 'Fix #42 ^ref');
	assert.strictEqual(created.path, 'Cards/Fix 42 ref.md');
	assert.deepEqual(createdPaths, ['Cards/Fix 42 ref.md']);
});

void test('ensureCardTextFile normalizes root and folder parent paths without leading double slashes', async () => {
	const createdPaths: string[] = [];
	const createApp = (parentPath: string) => ({
		fileManager: {
			getNewFileParent: () => ({ path: parentPath }),
		},
		vault: {
			getAbstractFileByPath: () => null,
			create: (path: string) => {
				createdPaths.push(path);
				return Promise.resolve({ path });
			},
		},
	});

	const rootFile = await ensureCardTextFile(createApp('/') as never, 'Board.md', 'Task');
	const nestedFile = await ensureCardTextFile(
		createApp('Projects/') as never,
		'Projects/Board.md',
		'Task',
	);

	assert.strictEqual(rootFile.path, 'Task.md');
	assert.strictEqual(nestedFile.path, 'Projects/Task.md');
	assert.deepEqual(createdPaths, ['Task.md', 'Projects/Task.md']);
});

import {
	applyEventFrontmatterWithSnapshot,
	createEventFrontmatterSnapshot,
	restoreEventFrontmatterSnapshot,
	runEventModificationTransaction,
} from '../../services/event-modification-transaction.ts';
import { assert, expect, test } from 'vitest';

void test('runEventModificationTransaction restores owned event fields and path after a partial write fails', async () => {
	const sourcePath = 'Events/2026-03-01 Before.md';
	const nextPath = 'Events/2026-03-02 After.md';
	const target = { path: sourcePath };
	let eventTitle = 'Before';
	const operations: string[] = [];
	const committedPaths: string[] = [];

	await expect(
		runEventModificationTransaction({
			target,
			sourcePath,
			nextPath,
			rename: (path) => {
				operations.push(`rename:${target.path}->${path}`);
				target.path = path;
				return Promise.resolve();
			},
			writeFrontmatter: () => {
				eventTitle = 'After';
				return Promise.reject(new Error('frontmatter write failed'));
			},
			syncBacklink: () => Promise.resolve(),
			restoreBacklink: () => Promise.resolve(),
			restoreEvent: () => {
				operations.push('restore-event');
				eventTitle = 'Before';
				return Promise.resolve();
			},
			onCommitted: (path) => committedPaths.push(path),
			onRollbackFailed: () => undefined,
		}),
	).rejects.toThrow('frontmatter write failed');

	assert.strictEqual(target.path, sourcePath);
	assert.strictEqual(eventTitle, 'Before');
	assert.deepEqual(committedPaths, []);
	assert.deepEqual(operations, [
		`rename:${sourcePath}->${nextPath}`,
		'restore-event',
		`rename:${nextPath}->${sourcePath}`,
	]);
});

void test('runEventModificationTransaction compensates a partially written linked-card backlink', async () => {
	const sourcePath = 'Events/Before.md';
	const nextPath = 'Events/After.md';
	const target = { path: sourcePath };
	let backlink = 'old-link';
	const operations: string[] = [];

	await expect(
		runEventModificationTransaction({
			target,
			sourcePath,
			nextPath,
			rename: (path) => {
				target.path = path;
				operations.push(`rename:${path}`);
				return Promise.resolve();
			},
			writeFrontmatter: () => Promise.resolve(),
			syncBacklink: () => {
				backlink = 'partial-link';
				return Promise.reject(new Error('backlink failed'));
			},
			restoreBacklink: () => {
				backlink = 'old-link';
				operations.push('restore-backlink');
				return Promise.resolve();
			},
			restoreEvent: () => {
				operations.push('restore-event');
				return Promise.resolve();
			},
			onCommitted: () => undefined,
			onRollbackFailed: () => undefined,
		}),
	).rejects.toThrow('backlink failed');

	assert.strictEqual(backlink, 'old-link');
	assert.strictEqual(target.path, sourcePath);
	assert.deepEqual(operations, [
		`rename:${nextPath}`,
		'restore-backlink',
		'restore-event',
		`rename:${sourcePath}`,
	]);
});

void test('runEventModificationTransaction marks state uncertain when compensation fails', async () => {
	const sourcePath = 'Events/Before.md';
	const target = { path: sourcePath };
	const uncertainPaths: string[] = [];

	await expect(
		runEventModificationTransaction({
			target,
			sourcePath,
			nextPath: 'Events/After.md',
			rename: (path) => {
				target.path = path;
				return Promise.resolve();
			},
			writeFrontmatter: () => Promise.reject(new Error('write failed')),
			syncBacklink: () => Promise.resolve(),
			restoreBacklink: () => Promise.resolve(),
			restoreEvent: () => Promise.reject(new Error('restore failed')),
			onCommitted: () => undefined,
			onRollbackFailed: (path) => uncertainPaths.push(path),
		}),
	).rejects.toMatchObject({ eventStateUncertain: true });

	assert.strictEqual(target.path, sourcePath);
	assert.deepEqual(uncertainPaths, [sourcePath]);
});

void test('event frontmatter rollback restores owned fields without touching concurrent unrelated edits', () => {
	const frontmatter: Record<string, unknown> = { title: 'Before', custom: 'original' };
	const snapshot = createEventFrontmatterSnapshot();
	applyEventFrontmatterWithSnapshot(frontmatter, { title: 'After', endTime: '10:00' }, snapshot);
	frontmatter.custom = 'user edit';

	assert.strictEqual(restoreEventFrontmatterSnapshot(frontmatter, snapshot), true);
	assert.deepEqual(frontmatter, { title: 'Before', custom: 'user edit' });
});

void test('event frontmatter rollback preserves a concurrent edit to an owned field', () => {
	const frontmatter: Record<string, unknown> = { title: 'Before' };
	const snapshot = createEventFrontmatterSnapshot();
	applyEventFrontmatterWithSnapshot(frontmatter, { title: 'After' }, snapshot);
	frontmatter.title = 'User edit';

	assert.strictEqual(restoreEventFrontmatterSnapshot(frontmatter, snapshot), false);
	assert.strictEqual(frontmatter.title, 'User edit');
});

void test('restoreEventFrontmatterSnapshot is a no-op for an empty snapshot', () => {
	const frontmatter: Record<string, unknown> = { title: 'Unchanged', custom: 'value' };
	const snapshot = createEventFrontmatterSnapshot();

	assert.strictEqual(restoreEventFrontmatterSnapshot(frontmatter, snapshot), true);
	assert.deepEqual(frontmatter, { title: 'Unchanged', custom: 'value' });
});

void test('restoreEventFrontmatterSnapshot treats unpersisted writes already matching pre-write state as cleanly restored', () => {
	const diskBeforeWrite: Record<string, unknown> = {
		title: 'Before',
		endTime: '10:00',
	};
	const transientMutation: Record<string, unknown> = { ...diskBeforeWrite };
	const snapshot = createEventFrontmatterSnapshot();
	applyEventFrontmatterWithSnapshot(
		transientMutation,
		{ title: 'After', color: '#112233', endTime: undefined },
		snapshot,
	);

	assert.strictEqual(restoreEventFrontmatterSnapshot(diskBeforeWrite, snapshot), true);
	assert.deepEqual(diskBeforeWrite, {
		title: 'Before',
		endTime: '10:00',
	});
});

import {
	isPathInDirectory,
	registerVaultPathRefresh,
} from '../../../shared/vault/register-vault-refresh.ts';
import { assert, test } from 'vitest';

type EventName = 'create' | 'modify' | 'delete' | 'rename';

type Callback = (file: { path?: string | null }, oldPath?: string) => void;

type FakeVault = {
	on: (event: EventName, callback: Callback) => void;
	off: (event: EventName, callback: Callback) => void;
	trigger: (event: EventName, path: string, oldPath?: string) => void;
};

const createFakeVault = (): FakeVault => {
	const listeners = new Map<EventName, Set<Callback>>();
	const ensure = (event: EventName) => {
		const current = listeners.get(event);
		if (current) return current;
		const next = new Set<Callback>();
		listeners.set(event, next);
		return next;
	};
	return {
		on: (event, callback) => {
			ensure(event).add(callback);
		},
		off: (event, callback) => {
			ensure(event).delete(callback);
		},
		trigger: (event, path, oldPath) => {
			for (const callback of ensure(event)) {
				callback({ path }, oldPath);
			}
		},
	};
};

void test('isPathInDirectory matches directory and descendants only', () => {
	assert.strictEqual(isPathInDirectory('calendar', 'calendar'), true);
	assert.strictEqual(isPathInDirectory('calendar/day.md', 'calendar'), true);
	assert.strictEqual(isPathInDirectory('calendar/day.md', 'calendar/'), true);
	assert.strictEqual(isPathInDirectory('calendar\\day.md', 'calendar'), true);
	assert.strictEqual(isPathInDirectory('calendar2/day.md', 'calendar'), false);
	assert.strictEqual(isPathInDirectory('', 'calendar'), false);
	assert.strictEqual(isPathInDirectory(null, 'calendar'), false);
});

void test('registerVaultPathRefresh reacts only to matching paths and unsubscribes cleanly', () => {
	const calls: string[] = [];
	const fakeVault = createFakeVault();
	const unregister = registerVaultPathRefresh(
		fakeVault as unknown as import('obsidian').Vault,
		'calendar',
		() => {
			calls.push('reload');
		},
	);

	fakeVault.trigger('create', 'calendar/a.md');
	fakeVault.trigger('modify', 'calendar/b.md');
	fakeVault.trigger('delete', 'other/c.md');
	fakeVault.trigger('rename', 'calendar');
	fakeVault.trigger('rename', 'outside/renamed.md', 'calendar/renamed.md');

	assert.deepEqual(calls, ['reload', 'reload', 'reload', 'reload']);

	unregister();
	fakeVault.trigger('create', 'calendar/d.md');
	assert.deepEqual(calls, ['reload', 'reload', 'reload', 'reload']);
});

void test('registerVaultPathRefresh follows a changing directory provider', () => {
	const calls: string[] = [];
	const fakeVault = createFakeVault();
	let directory = 'calendar';
	const unregister = registerVaultPathRefresh(
		fakeVault as unknown as import('obsidian').Vault,
		() => directory,
		() => {
			calls.push('reload');
		},
	);

	fakeVault.trigger('create', 'calendar/a.md');
	directory = 'archive';
	fakeVault.trigger('create', 'calendar/b.md');
	fakeVault.trigger('create', 'archive/c.md');

	assert.deepEqual(calls, ['reload', 'reload']);
	unregister();
});

const createFakeMetadataCache = (resolved?: boolean) => {
	const listeners = new Map<'changed' | 'resolved', Set<(...args: unknown[]) => void>>();
	const ensure = (event: 'changed' | 'resolved') => {
		let set = listeners.get(event);
		if (!set) {
			set = new Set();
			listeners.set(event, set);
		}
		return set;
	};
	return {
		resolved,
		on: (event: 'changed' | 'resolved', callback: (...args: unknown[]) => void) => {
			ensure(event).add(callback);
			return { event, callback };
		},
		off: (event: 'changed' | 'resolved', callback: (...args: unknown[]) => void) => {
			ensure(event).delete(callback);
		},
		offref: (ref: { event: 'changed' | 'resolved'; callback: (...args: unknown[]) => void }) => {
			ensure(ref.event).delete(ref.callback);
		},
		triggerResolved: () => {
			for (const cb of ensure('resolved')) {
				cb();
			}
		},
		triggerChanged: (path: string) => {
			for (const cb of ensure('changed')) {
				cb({ path });
			}
		},
	};
};

void test('registerVaultPathRefresh ignores unrelated resolved events once metadataCache is resolved', () => {
	const fakeVault = createFakeVault();
	const fakeCache = createFakeMetadataCache(true);
	let reloads = 0;

	const unregister = registerVaultPathRefresh(
		{
			vault: fakeVault as unknown as import('obsidian').Vault,
			metadataCache: fakeCache as unknown as import('obsidian').MetadataCache,
		},
		'calendar',
		() => {
			reloads += 1;
		},
	);

	fakeVault.trigger('modify', 'notes/unrelated.md');
	fakeCache.triggerChanged('notes/unrelated.md');
	fakeCache.triggerResolved();
	assert.strictEqual(reloads, 0);

	fakeVault.trigger('modify', 'calendar/event.md');
	assert.strictEqual(reloads, 1);
	fakeCache.triggerResolved();
	assert.strictEqual(reloads, 2);

	fakeCache.triggerResolved();
	assert.strictEqual(reloads, 2);
	unregister();
});

void test('registerVaultPathRefresh reloads once on initial resolve from unresolved cache', () => {
	const fakeVault = createFakeVault();
	const fakeCache = createFakeMetadataCache(false);
	let reloads = 0;

	const unregister = registerVaultPathRefresh(
		{
			vault: fakeVault as unknown as import('obsidian').Vault,
			metadataCache: fakeCache as unknown as import('obsidian').MetadataCache,
		},
		'calendar',
		() => {
			reloads += 1;
		},
	);

	fakeCache.triggerResolved();
	assert.strictEqual(reloads, 1);

	fakeVault.trigger('modify', 'notes/unrelated.md');
	fakeCache.triggerResolved();
	assert.strictEqual(reloads, 1);
	unregister();
});

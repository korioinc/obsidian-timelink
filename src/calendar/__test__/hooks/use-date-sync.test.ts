import { useSyncedCurrentDate } from '../../hooks/use-date-sync.ts';
import { assert, test, vi } from 'vitest';

const hookHarness = vi.hoisted(() => ({
	states: [] as unknown[],
	effects: [] as Array<{ effect: () => void; deps: unknown[] | undefined }>,
	refs: [] as Array<{ current: unknown }>,
	stateCursor: 0,
	refCursor: 0,
	effectCursor: 0,
}));

const depsChanged = (prev: unknown[] | undefined, next: unknown[] | undefined): boolean => {
	if (!prev || !next || prev.length !== next.length) return true;
	return next.some((value, index) => !Object.is(value, prev[index]));
};

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const idx = hookHarness.stateCursor++;
		if (idx >= hookHarness.states.length) {
			const initialValue = typeof initial === 'function' ? (initial as () => T)() : initial;
			hookHarness.states.push(initialValue);
		}
		const setter = (next: T | ((prev: T) => T)) => {
			hookHarness.states[idx] =
				typeof next === 'function' ? (next as (prev: T) => T)(hookHarness.states[idx] as T) : next;
		};
		return [hookHarness.states[idx], setter];
	},
	useRef: <T>(initial: T) => {
		const idx = hookHarness.refCursor++;
		if (idx >= hookHarness.refs.length) {
			hookHarness.refs.push({ current: initial });
		}
		return hookHarness.refs[idx];
	},
	useEffect: (effect: () => void, deps?: unknown[]) => {
		const idx = hookHarness.effectCursor++;
		const previous = hookHarness.effects[idx];
		if (!previous || depsChanged(previous.deps, deps)) {
			hookHarness.effects[idx] = { effect, deps };
			effect();
		}
	},
}));

const renderHook = (date: Date) => {
	hookHarness.stateCursor = 0;
	hookHarness.refCursor = 0;
	hookHarness.effectCursor = 0;
	return useSyncedCurrentDate(date);
};

void test('useSyncedCurrentDate ignores invalid NaN Date inputs without overwriting valid date and syncs valid changes', () => {
	hookHarness.states.length = 0;
	hookHarness.effects.length = 0;
	hookHarness.refs.length = 0;

	const initial = new Date(2026, 4, 10);
	const firstRender = renderHook(initial);
	assert.strictEqual(firstRender.currentDate.getTime(), initial.getTime());

	const invalidRender = renderHook(new Date('invalid-date'));
	assert.strictEqual(invalidRender.currentDate.getTime(), initial.getTime());

	const nextValid = new Date(2026, 4, 20);
	renderHook(nextValid);
	const syncedRender = renderHook(nextValid);
	assert.strictEqual(syncedRender.currentDate.getTime(), nextValid.getTime());
});

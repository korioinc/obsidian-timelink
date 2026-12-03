import { useDateSelection } from '../../hooks/use-calendar-selections.ts';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

type EffectCleanup = () => void;

const harness = vi.hoisted(() => ({
	cleanups: [] as EffectCleanup[],
	stateUpdates: [] as unknown[],
}));

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const initialValue = typeof initial === 'function' ? (initial as () => T)() : initial;
		const setter = (next: T | ((prev: T) => T)) => {
			const resolved = typeof next === 'function' ? (next as (prev: T) => T)(initialValue) : next;
			harness.stateUpdates.push(resolved);
		};
		return [initialValue, setter] as const;
	},
	useRef: <T>(initialValue: T) => ({ current: initialValue }),
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useMemo: <T>(factory: () => T) => factory(),
	useEffect: (effect: () => void | EffectCleanup) => {
		const cleanup = effect();
		if (cleanup) harness.cleanups.push(cleanup);
	},
}));

beforeEach(() => {
	harness.cleanups.length = 0;
	harness.stateUpdates.length = 0;
	vi.stubGlobal('window', {
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
	});
});

afterEach(() => {
	for (const cleanup of harness.cleanups) {
		cleanup();
	}
	vi.unstubAllGlobals();
});

void test('useDateSelection ignores touch and secondary pointers while allowing mouse selection', () => {
	const indexByDateKey = new Map([
		['2026-12-03', 0],
		['2026-12-04', 1],
	]);
	const { beginSelection } = useDateSelection({
		indexByDateKey,
		setCreateModal: () => undefined,
		isSelectionBlocked: false,
	});

	beginSelection('2026-12-03', {
		pointerType: 'touch',
		isPrimary: true,
		button: 0,
	} as unknown as PointerEvent);
	assert.strictEqual(harness.stateUpdates.length, 0);

	beginSelection('2026-12-03', {
		pointerType: 'mouse',
		isPrimary: false,
		button: 0,
	} as unknown as PointerEvent);
	assert.strictEqual(harness.stateUpdates.length, 0);

	beginSelection('2026-12-03', {
		pointerType: 'mouse',
		isPrimary: true,
		button: 0,
	} as unknown as PointerEvent);
	assert.strictEqual(harness.stateUpdates.length, 1);
	assert.strictEqual((harness.stateUpdates[0] as { isSelecting?: boolean }).isSelecting, true);
});

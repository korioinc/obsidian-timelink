import { createAllDayEventSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import type { EditableEventResponse } from '../../../shared/event/types.ts';
import { useAllDayEventInteractions } from '../../hooks/use-all-day-event-interactions.ts';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

type EffectCleanup = () => void;
type WindowListener = (event: unknown) => void;

const hookState = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	memos: [] as Array<{ deps: unknown[]; value: unknown }>,
	effects: [] as Array<{ deps: unknown[] | undefined; cleanup?: EffectCleanup | void }>,
	pendingEffects: [] as Array<() => void>,
	pendingTimers: [] as Array<() => void>,
	windowListeners: new Map<string, Set<WindowListener>>(),
	cursor: 0,
	rerender: null as (() => void) | null,
}));

const depsChanged = (prev: unknown[] | undefined, next: unknown[] | undefined): boolean => {
	if (!prev || !next) return true;
	if (prev.length !== next.length) return true;
	for (let i = 0; i < prev.length; i += 1) {
		if (!Object.is(prev[i], next[i])) return true;
	}
	return false;
};

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const index = hookState.cursor++;
		if (!(index in hookState.states)) {
			hookState.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		const setter = (next: T | ((prev: T) => T)) => {
			const prev = hookState.states[index] as T;
			const resolved = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			if (!Object.is(prev, resolved)) {
				hookState.states[index] = resolved;
				hookState.rerender?.();
			}
		};
		return [hookState.states[index] as T, setter] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = hookState.cursor++;
		if (!(index in hookState.refs)) {
			hookState.refs[index] = { current: initialValue };
		}
		return hookState.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T, deps: unknown[]) => {
		const index = hookState.cursor++;
		const existing = hookState.memos[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			hookState.memos[index] = { deps, value: callback };
		}
		return hookState.memos[index]?.value as T;
	},
	useMemo: <T>(factory: () => T, deps: unknown[]) => {
		const index = hookState.cursor++;
		const existing = hookState.memos[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			const value = factory();
			hookState.memos[index] = { deps, value };
		}
		return hookState.memos[index]?.value as T;
	},
	useEffect: (effect: () => void | EffectCleanup, deps?: unknown[]) => {
		const index = hookState.cursor++;
		const existing = hookState.effects[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			// Match Preact's async post-paint useEffect scheduling instead of running synchronously.
			hookState.pendingEffects.push(() => {
				existing?.cleanup?.();
				hookState.effects[index] = { deps, cleanup: effect() };
			});
		}
	},
}));

const flushEffects = () => {
	while (hookState.pendingEffects.length > 0) {
		const next = hookState.pendingEffects.shift();
		next?.();
	}
};

const flushTimers = () => {
	while (hookState.pendingTimers.length > 0) {
		const next = hookState.pendingTimers.shift();
		next?.();
	}
};

const createWindowMock = (listeners: Map<string, Set<WindowListener>>) => ({
	addEventListener: (type: string, listener: WindowListener) => {
		let set = listeners.get(type);
		if (!set) {
			set = new Set();
			listeners.set(type, set);
		}
		set.add(listener);
	},
	removeEventListener: (type: string, listener: WindowListener) => {
		listeners.get(type)?.delete(listener);
	},
	setTimeout: (fn: () => void) => {
		hookState.pendingTimers.push(fn);
		return hookState.pendingTimers.length;
	},
	clearTimeout: () => undefined,
});

const dispatchListeners = (
	listeners: Map<string, Set<WindowListener>>,
	type: string,
	event: unknown,
) => {
	const set = listeners.get(type);
	if (!set) return;
	for (const listener of [...set]) {
		listener(event);
	}
};

beforeEach(() => {
	hookState.states.length = 0;
	hookState.refs.length = 0;
	hookState.memos.length = 0;
	hookState.effects.length = 0;
	hookState.pendingEffects.length = 0;
	hookState.pendingTimers.length = 0;
	hookState.windowListeners.clear();
	hookState.cursor = 0;
	hookState.rerender = null;

	vi.stubGlobal('window', createWindowMock(hookState.windowListeners));
});

afterEach(() => {
	for (const effect of hookState.effects) {
		effect?.cleanup?.();
	}
	vi.unstubAllGlobals();
});

const setupAllDayHook = () => {
	const segment = createAllDayEventSegment({ date: '2026-03-01', title: 'Resize task' });
	const indexByDateKey = new Map([
		['2026-03-01', 0],
		['2026-03-04', 3],
		['2026-03-06', 5],
	]);
	const getDateKeyFromPointer = vi.fn((clientX: number) =>
		clientX >= 250 ? '2026-03-06' : '2026-03-04',
	);
	const onMoveEvent = vi.fn<(next: EditableEventResponse, prev: EditableEventResponse) => void>();
	const onSaveEvent = vi.fn<(next: EditableEventResponse, prev: EditableEventResponse) => void>();
	const isResizingRef = { current: false };
	const popoverDragRef = { current: false };

	let latestResult!: ReturnType<typeof useAllDayEventInteractions>;
	let isRendering = false;
	let needsRerender = false;
	const render = () => {
		if (isRendering) {
			needsRerender = true;
			return;
		}
		isRendering = true;
		try {
			do {
				needsRerender = false;
				hookState.cursor = 0;
				latestResult = useAllDayEventInteractions({
					getDateKeyFromPointer,
					indexByDateKey,
					onMoveEvent,
					onSaveEvent,
					isResizingRef,
					popoverDragRef,
				});
			} while (needsRerender);
		} finally {
			isRendering = false;
		}
	};

	hookState.rerender = render;
	render();
	flushEffects();

	return {
		segment,
		getDateKeyFromPointer,
		onSaveEvent,
		isResizingRef,
		getLatestResult: () => latestResult,
	};
};

void test('useAllDayEventInteractions commits and resets quick touch taps and cancels before async effects flush', () => {
	const { segment, onSaveEvent, isResizingRef, getLatestResult } = setupAllDayHook();
	const capturedPointers = new Set<number>();
	const target = {
		ownerDocument: null,
		setPointerCapture: vi.fn((id: number) => capturedPointers.add(id)),
		hasPointerCapture: (id: number) => capturedPointers.has(id),
		releasePointerCapture: vi.fn((id: number) => capturedPointers.delete(id)),
	} as unknown as HTMLElement;

	getLatestResult().handleResizeBarStart(segment, 7, target);
	assert.strictEqual(isResizingRef.current, true);
	assert.strictEqual(getLatestResult().allDayResizing, segment);
	assert.strictEqual(capturedPointers.has(7), true);

	// Do NOT flushEffects() before pointercancel to simulate fast scroll cancel before Preact paint.
	dispatchListeners(hookState.windowListeners, 'pointercancel', { pointerId: 7 });
	assert.strictEqual(isResizingRef.current, false);
	assert.strictEqual(getLatestResult().allDayResizing, null);
	assert.strictEqual(capturedPointers.has(7), false);
	assert.strictEqual(onSaveEvent.mock.calls.length, 0);
	assert.strictEqual(hookState.windowListeners.get('pointerup')?.size ?? 0, 0);

	// Repeat immediately with pointerup without flushing async effects first.
	getLatestResult().handleResizeBarStart(segment, 9, target);
	assert.strictEqual(isResizingRef.current, true);
	dispatchListeners(hookState.windowListeners, 'pointerup', {
		pointerId: 9,
		clientX: 200,
		clientY: 100,
	});
	assert.strictEqual(getLatestResult().allDayResizing, null);
	assert.strictEqual(capturedPointers.has(9), false);
	assert.strictEqual(onSaveEvent.mock.calls.length, 0);
	flushTimers();
	assert.strictEqual(isResizingRef.current, false);
});

void test('useAllDayEventInteractions scopes active resize gestures to the initiating pointerId on target window', () => {
	const { segment, getDateKeyFromPointer, onSaveEvent, isResizingRef, getLatestResult } =
		setupAllDayHook();
	const popoutListeners = new Map<string, Set<WindowListener>>();
	const popoutWindow = createWindowMock(popoutListeners);
	const target = {
		ownerDocument: { defaultView: popoutWindow },
	} as unknown as HTMLElement;

	getLatestResult().handleResizeBarStart(segment, 7, target);
	flushEffects();
	assert.strictEqual(isResizingRef.current, true);
	assert.strictEqual(getLatestResult().allDayResizing, segment);
	assert.strictEqual((hookState.windowListeners.get('pointermove')?.size ?? 0) === 0, true);
	assert.strictEqual((popoutListeners.get('pointermove')?.size ?? 0) > 0, true);

	// Secondary finger move/up must not hijack or end the active resize session.
	dispatchListeners(popoutListeners, 'pointermove', { pointerId: 8, clientX: 300, clientY: 100 });
	dispatchListeners(popoutListeners, 'pointerup', { pointerId: 8, clientX: 300, clientY: 100 });
	assert.strictEqual(getDateKeyFromPointer.mock.calls.length, 0);
	assert.strictEqual(onSaveEvent.mock.calls.length, 0);
	assert.strictEqual(isResizingRef.current, true);
	assert.strictEqual(getLatestResult().allDayResizing, segment);

	// Initiating pointer moves and releases cleanly to save the resized end date.
	dispatchListeners(popoutListeners, 'pointermove', { pointerId: 7, clientX: 200, clientY: 100 });
	dispatchListeners(popoutListeners, 'pointerup', { pointerId: 7, clientX: 200, clientY: 100 });
	flushTimers();

	assert.deepEqual(getDateKeyFromPointer.mock.calls, [[200, 100]]);
	assert.strictEqual(onSaveEvent.mock.calls.length, 1);
	assert.strictEqual(onSaveEvent.mock.calls[0]?.[0]?.[0]?.endDate, '2026-03-04');
	assert.strictEqual(getLatestResult().allDayResizing, null);
	assert.strictEqual(isResizingRef.current, false);
});

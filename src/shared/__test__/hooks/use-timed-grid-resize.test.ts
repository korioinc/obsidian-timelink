import type { EditableEventResponse } from '../../event/types.ts';
import { useTimedGridResize } from '../../hooks/use-timed-grid-resize.ts';
import { createTimedEventSegment } from '../helpers/event-factories.ts';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

type EffectCleanup = () => void;
type WindowListener = (event: unknown) => void;

const hookState = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	memos: [] as Array<{ deps: unknown[]; value: unknown }>,
	effects: [] as Array<{ deps: unknown[] | undefined; cleanup?: EffectCleanup | void }>,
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
			existing?.cleanup?.();
			hookState.effects[index] = { deps, cleanup: effect() };
		}
	},
}));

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

const flushTimers = () => {
	while (hookState.pendingTimers.length > 0) {
		const next = hookState.pendingTimers.shift();
		next?.();
	}
};

beforeEach(() => {
	hookState.states.length = 0;
	hookState.refs.length = 0;
	hookState.memos.length = 0;
	hookState.effects.length = 0;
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

void test('useTimedGridResize guards secondary/non-left pointers, scopes to pointerId, commits save, and handles pointercancel', () => {
	const segment = createTimedEventSegment({
		date: '2026-12-03',
		startTime: '09:00',
		endTime: '10:00',
	});
	const popoutListeners = new Map<string, Set<WindowListener>>();
	const popoutWindow = createWindowMock(popoutListeners);
	const timeGridRef = {
		current: {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 28 * 48 }),
			ownerDocument: { defaultView: popoutWindow },
		} as unknown as HTMLDivElement,
	};
	const onSaveEvent = vi.fn<(next: EditableEventResponse, prev: EditableEventResponse) => void>();
	const isResizingRef = { current: false };

	let latestResult!: ReturnType<typeof useTimedGridResize>;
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
				latestResult = useTimedGridResize({
					timeGridRef,
					dateKeys: ['2026-12-03'],
					slotHeight: 28,
					slotMinutes: 30,
					isResizingRef,
					onSaveEvent,
				});
			} while (needsRerender);
		} finally {
			isRendering = false;
		}
	};

	hookState.rerender = render;
	render();

	latestResult.handleTimedResizeStart(segment, {
		isPrimary: false,
		button: 0,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	} as unknown as PointerEvent);
	assert.strictEqual(isResizingRef.current, false);
	assert.strictEqual(latestResult.timedResizing, null);

	latestResult.handleTimedResizeStart(segment, {
		isPrimary: true,
		button: 2,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	} as unknown as PointerEvent);
	assert.strictEqual(isResizingRef.current, false);

	const capturedPointers = new Set<number>();
	const handleEl = {
		ownerDocument: { defaultView: popoutWindow },
		setPointerCapture: vi.fn((id: number) => capturedPointers.add(id)),
		hasPointerCapture: (id: number) => capturedPointers.has(id),
		releasePointerCapture: vi.fn((id: number) => capturedPointers.delete(id)),
	} as unknown as HTMLElement;

	latestResult.handleTimedResizeStart(segment, {
		isPrimary: true,
		pointerId: 5,
		button: 0,
		currentTarget: handleEl,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	} as unknown as PointerEvent);

	assert.strictEqual(isResizingRef.current, true);
	assert.strictEqual(capturedPointers.has(5), true);
	assert.strictEqual(latestResult.timedResizing, segment);

	// Secondary finger cannot hijack or prematurely finish the resize.
	dispatchListeners(popoutListeners, 'pointermove', {
		pointerId: 6,
		clientX: 40,
		clientY: 28 * 30,
	});
	dispatchListeners(popoutListeners, 'pointerup', {
		pointerId: 6,
		clientX: 40,
		clientY: 28 * 30,
	});
	assert.strictEqual(onSaveEvent.mock.calls.length, 0);
	assert.strictEqual(latestResult.timedResizing, segment);

	// Primary finger moves to 12:00 (row 24 * 30 = 720m) and commits.
	dispatchListeners(popoutListeners, 'pointermove', {
		pointerId: 5,
		clientX: 40,
		clientY: 28 * 24,
	});
	dispatchListeners(popoutListeners, 'pointerup', {
		pointerId: 5,
		clientX: 40,
		clientY: 28 * 24,
	});
	assert.strictEqual(capturedPointers.has(5), false);
	assert.strictEqual(latestResult.timedResizing, null);
	assert.strictEqual(onSaveEvent.mock.calls.length, 1);
	assert.strictEqual(onSaveEvent.mock.calls[0]?.[0]?.[0]?.endTime, '12:00');
	flushTimers();
	assert.strictEqual(isResizingRef.current, false);

	// Cancelled resize clears flag synchronously without saving.
	latestResult.handleTimedResizeStart(segment, {
		isPrimary: true,
		pointerId: 8,
		button: 0,
		currentTarget: handleEl,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	} as unknown as PointerEvent);
	assert.strictEqual(isResizingRef.current, true);
	dispatchListeners(popoutListeners, 'pointercancel', { pointerId: 8 });
	assert.strictEqual(isResizingRef.current, false);
	assert.strictEqual(latestResult.timedResizing, null);
	assert.strictEqual(onSaveEvent.mock.calls.length, 1);
});

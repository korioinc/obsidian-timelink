import { useTimeGridSelection } from '../../hooks/use-time-grid-selection.ts';
import { exceedsTouchTapSlop, TOUCH_TAP_SLOP_PX } from '../../time-grid/pointer-geometry.ts';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

type EffectCleanup = () => void;
type WindowListener = (event: unknown) => void;

const harness = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	memos: [] as Array<{ deps: unknown[]; value: unknown }>,
	effects: [] as Array<{ deps: unknown[] | undefined; cleanup?: EffectCleanup | void }>,
	stateUpdates: [] as unknown[],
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
		const index = harness.cursor++;
		if (!(index in harness.states)) {
			harness.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		const setter = (next: T | ((prev: T) => T)) => {
			const prev = harness.states[index] as T;
			const resolved = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			harness.stateUpdates.push(resolved);
			if (!Object.is(prev, resolved)) {
				harness.states[index] = resolved;
				harness.rerender?.();
			}
		};
		return [harness.states[index] as T, setter] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = harness.cursor++;
		if (!(index in harness.refs)) {
			harness.refs[index] = { current: initialValue };
		}
		return harness.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T, deps: unknown[]) => {
		const index = harness.cursor++;
		const existing = harness.memos[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			harness.memos[index] = { deps, value: callback };
		}
		return harness.memos[index]?.value as T;
	},
	useMemo: <T>(factory: () => T, deps: unknown[]) => {
		const index = harness.cursor++;
		const existing = harness.memos[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			const value = factory();
			harness.memos[index] = { deps, value };
		}
		return harness.memos[index]?.value as T;
	},
	useEffect: (effect: () => void | EffectCleanup, deps?: unknown[]) => {
		const index = harness.cursor++;
		const existing = harness.effects[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			existing?.cleanup?.();
			harness.effects[index] = { deps, cleanup: effect() };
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
});

const dispatchWindowEvent = (
	type: string,
	event: unknown,
	listeners: Map<string, Set<WindowListener>> = harness.windowListeners,
) => {
	const set = listeners.get(type);
	if (!set) return;
	for (const listener of [...set]) {
		listener(event);
	}
};

const createTargetElement = (defaultView: unknown = null) => {
	const setPointerCapture = vi.fn();
	const releasePointerCapture = vi.fn();
	const hasPointerCapture = vi.fn(() => false);
	const target = {
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			width: 100,
			height: 48 * 28,
		}),
		setPointerCapture,
		releasePointerCapture,
		hasPointerCapture,
		ownerDocument: defaultView ? { defaultView } : null,
	} as unknown as HTMLDivElement;
	return { target, setPointerCapture };
};

const renderSelectionHook = (
	params: Omit<
		Parameters<typeof useTimeGridSelection>[0],
		'dateKeys' | 'slotHeight' | 'stepMinutes'
	>,
) => {
	let currentParams = params;
	let latestResult!: ReturnType<typeof useTimeGridSelection>;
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
				harness.cursor = 0;
				latestResult = useTimeGridSelection({
					dateKeys: ['2026-12-03'],
					slotHeight: 28,
					stepMinutes: 30,
					...currentParams,
				});
			} while (needsRerender);
		} finally {
			isRendering = false;
		}
	};

	harness.rerender = render;
	render();

	return {
		getResult: () => latestResult,
		rerenderWith: (nextParams: Partial<typeof currentParams>) => {
			currentParams = { ...currentParams, ...nextParams };
			render();
		},
	};
};

beforeEach(() => {
	harness.states.length = 0;
	harness.refs.length = 0;
	harness.memos.length = 0;
	harness.effects.length = 0;
	harness.stateUpdates.length = 0;
	harness.windowListeners.clear();
	harness.cursor = 0;
	harness.rerender = null;
	vi.stubGlobal('window', createWindowMock(harness.windowListeners));
});

afterEach(() => {
	for (const effect of harness.effects) {
		effect?.cleanup?.();
	}
	vi.unstubAllGlobals();
});

void test('exceedsTouchTapSlop respects the configured touch movement threshold', () => {
	assert.strictEqual(exceedsTouchTapSlop(100, 200, 100 + TOUCH_TAP_SLOP_PX, 200), false);
	assert.strictEqual(exceedsTouchTapSlop(100, 200, 100, 200 - TOUCH_TAP_SLOP_PX), false);
	assert.strictEqual(exceedsTouchTapSlop(100, 200, 100, 200 + TOUCH_TAP_SLOP_PX + 1), true);
	assert.strictEqual(exceedsTouchTapSlop(100, 200, 100 - TOUCH_TAP_SLOP_PX - 1, 200), true);
});

void test('useTimeGridSelection opens create modal on touch tap without capturing pointer or entering drag state', () => {
	const setCreateModal = vi.fn();
	const { target, setPointerCapture } = createTargetElement();
	const { getResult } = renderSelectionHook({
		defaultTaskEvent: true,
		isSelectionBlocked: false,
		setCreateModal,
	});

	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 1,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 28 * 4,
		currentTarget: target,
	} as unknown as PointerEvent);

	assert.strictEqual(setPointerCapture.mock.calls.length, 0);
	assert.strictEqual(
		harness.stateUpdates.some((state) => (state as { isSelecting?: boolean }).isSelecting === true),
		false,
	);

	// Secondary finger events are ignored while primary touch tap completes.
	dispatchWindowEvent('pointermove', { pointerId: 99, clientX: 40, clientY: 28 * 20 });
	dispatchWindowEvent('pointerup', { pointerId: 99, clientX: 40, clientY: 28 * 20 });
	assert.strictEqual(setCreateModal.mock.calls.length, 0);

	dispatchWindowEvent('pointermove', { pointerId: 1, clientX: 43, clientY: 28 * 4 + 5 });
	dispatchWindowEvent('pointerup', { pointerId: 1, clientX: 43, clientY: 28 * 4 + 5 });

	assert.strictEqual(setCreateModal.mock.calls.length, 1);
	assert.deepEqual(setCreateModal.mock.calls[0]?.[0], {
		title: '',
		startDate: '2026-12-03',
		endDate: '2026-12-03',
		allDay: false,
		taskEvent: true,
		startTime: '02:00',
		endTime: '02:30',
		isCompleted: false,
		color: '',
	});
});

void test('useTimeGridSelection cancels touch tap on scroll, pointerup slop, blocked transitions, pointercancel, and secondary pointers', () => {
	const setCreateModal = vi.fn();
	const { target } = createTargetElement();
	const { getResult, rerenderWith } = renderSelectionHook({
		isSelectionBlocked: false,
		setCreateModal,
	});

	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 2,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 100,
		currentTarget: target,
	} as unknown as PointerEvent);
	dispatchWindowEvent('pointermove', { pointerId: 2, clientX: 40, clientY: 120 });
	dispatchWindowEvent('pointerup', { pointerId: 2, clientX: 40, clientY: 120 });
	assert.strictEqual(setCreateModal.mock.calls.length, 0);

	// Fast swipe where pointerup exceeds slop without an intermediate pointermove.
	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 3,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 100,
		currentTarget: target,
	} as unknown as PointerEvent);
	dispatchWindowEvent('pointerup', {
		pointerId: 3,
		clientX: 40,
		clientY: 100 + TOUCH_TAP_SLOP_PX + 2,
	});
	assert.strictEqual(setCreateModal.mock.calls.length, 0);

	// Selection becomes blocked before pointerup completes.
	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 4,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 100,
		currentTarget: target,
	} as unknown as PointerEvent);
	rerenderWith({ isSelectionBlocked: true });
	dispatchWindowEvent('pointerup', { pointerId: 4, clientX: 40, clientY: 100 });
	assert.strictEqual(setCreateModal.mock.calls.length, 0);
	rerenderWith({ isSelectionBlocked: false });

	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 5,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 100,
		currentTarget: target,
	} as unknown as PointerEvent);
	dispatchWindowEvent('pointercancel', { pointerId: 5 });
	dispatchWindowEvent('pointerup', { pointerId: 5, clientX: 40, clientY: 100 });
	assert.strictEqual(setCreateModal.mock.calls.length, 0);

	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 6,
		isPrimary: false,
		button: 0,
		clientX: 40,
		clientY: 100,
		currentTarget: target,
	} as unknown as PointerEvent);
	dispatchWindowEvent('pointerup', { pointerId: 6, clientX: 40, clientY: 100 });
	assert.strictEqual(setCreateModal.mock.calls.length, 0);
});

void test('useTimeGridSelection scopes touch tap listeners to popout ownerDocument defaultView', () => {
	const setCreateModal = vi.fn();
	const popoutListeners = new Map<string, Set<WindowListener>>();
	const popoutWindow = createWindowMock(popoutListeners);
	const { target } = createTargetElement(popoutWindow);
	const { getResult } = renderSelectionHook({
		isSelectionBlocked: false,
		setCreateModal,
	});

	getResult().handleTimeGridPointerDown({
		pointerType: 'touch',
		pointerId: 7,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 28 * 2,
		currentTarget: target,
	} as unknown as PointerEvent);

	assert.strictEqual((harness.windowListeners.get('pointerup')?.size ?? 0) === 0, true);
	assert.strictEqual((popoutListeners.get('pointerup')?.size ?? 0) > 0, true);

	dispatchWindowEvent('pointerup', { pointerId: 7, clientX: 40, clientY: 28 * 2 }, popoutListeners);
	assert.strictEqual(setCreateModal.mock.calls.length, 1);
});

void test('useTimeGridSelection preserves mouse drag range selection', () => {
	const setCreateModal = vi.fn();
	const { target, setPointerCapture } = createTargetElement();
	const { getResult } = renderSelectionHook({
		isSelectionBlocked: false,
		setCreateModal,
	});

	getResult().handleTimeGridPointerDown({
		pointerType: 'mouse',
		pointerId: 8,
		isPrimary: true,
		button: 0,
		clientX: 40,
		clientY: 28 * 2,
		currentTarget: target,
	} as unknown as PointerEvent);

	assert.strictEqual(setPointerCapture.mock.calls.length, 1);
	assert.strictEqual(
		harness.stateUpdates.some((state) => (state as { isSelecting?: boolean }).isSelecting === true),
		true,
	);

	dispatchWindowEvent('pointermove', { pointerId: 8, clientX: 40, clientY: 28 * 6 });
	dispatchWindowEvent('pointerup', { pointerId: 8, clientX: 40, clientY: 28 * 6 });

	assert.strictEqual(setCreateModal.mock.calls.length, 1);
	assert.deepEqual(setCreateModal.mock.calls[0]?.[0], {
		title: '',
		startDate: '2026-12-03',
		endDate: '2026-12-03',
		allDay: false,
		taskEvent: false,
		startTime: '01:00',
		endTime: '03:00',
		isCompleted: false,
		color: '',
	});
});

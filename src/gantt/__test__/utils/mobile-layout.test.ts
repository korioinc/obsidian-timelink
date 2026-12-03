import { GanttEventRow } from '../../_components/GanttEventRow.tsx';
import { GanttHeader } from '../../_components/GanttHeader.tsx';
import { GanttYearGrid } from '../../_components/GanttYearGrid.tsx';
import {
	GANTT_BOARD_COLUMN_WIDTH,
	GANTT_DAY_COLUMN_WIDTH,
	GANTT_LABEL_COLUMN_WIDTH,
	GANTT_TASK_COLUMN_WIDTH,
} from '../../constants.ts';
import {
	GANTT_COMPACT_BOARD_COLUMN_WIDTH,
	GANTT_COMPACT_BREAKPOINT_PX,
	GANTT_COMPACT_DAY_COLUMN_WIDTH,
	GANTT_COMPACT_TASK_COLUMN_WIDTH,
	resolveGanttColumnMetrics,
	resolveInitialGanttScrollLeft,
} from '../../services/year-grid-layout.ts';
import type { GanttYearView } from '../../types.ts';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

type EffectCleanup = () => void;

const ganttHookHarness = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	effects: [] as Array<{ deps: unknown[] | undefined; cleanup?: EffectCleanup | void }>,
	pendingEffects: [] as Array<() => void>,
	renderCount: 0,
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
		const index = ganttHookHarness.cursor++;
		if (!(index in ganttHookHarness.states)) {
			ganttHookHarness.states[index] =
				typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		const setter = (next: T | ((prev: T) => T)) => {
			const prev = ganttHookHarness.states[index] as T;
			const resolved = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			if (!Object.is(prev, resolved)) {
				ganttHookHarness.states[index] = resolved;
				ganttHookHarness.rerender?.();
			}
		};
		return [ganttHookHarness.states[index] as T, setter] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = ganttHookHarness.cursor++;
		if (!(index in ganttHookHarness.refs)) {
			ganttHookHarness.refs[index] = { current: initialValue };
		}
		return ganttHookHarness.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useEffect: (effect: () => void | EffectCleanup, deps?: unknown[]) => {
		const index = ganttHookHarness.cursor++;
		const existing = ganttHookHarness.effects[index];
		if (!existing || depsChanged(existing.deps, deps)) {
			ganttHookHarness.pendingEffects.push(() => {
				existing?.cleanup?.();
				const entry: { deps: unknown[] | undefined; cleanup?: EffectCleanup | void } = { deps };
				ganttHookHarness.effects[index] = entry;
				entry.cleanup = effect();
			});
		}
	},
}));

const flushGanttEffects = () => {
	while (ganttHookHarness.pendingEffects.length > 0) {
		const next = ganttHookHarness.pendingEffects.shift();
		next?.();
	}
};

type ElementVNode = {
	type: unknown;
	props: {
		role?: string;
		tabIndex?: number;
		'aria-expanded'?: boolean;
		className?: string;
		style?: Record<string, unknown>;
		children?: unknown;
		onClick?: (event: { stopPropagation: () => void }) => void;
		onKeyDown?: (event: {
			key: string;
			preventDefault: () => void;
			stopPropagation: () => void;
		}) => void;
	};
};

const assignElementRef = (vnode: { ref?: unknown; props?: { ref?: unknown } }, value: unknown) => {
	const candidate = vnode.ref ?? vnode.props?.ref;
	if (candidate && typeof candidate === 'object' && 'current' in candidate) {
		candidate.current = value;
	}
};

const findFirstVNode = (
	node: unknown,
	predicate: (candidate: ElementVNode) => boolean,
): ElementVNode | null => {
	if (!node || typeof node !== 'object') return null;
	if (Array.isArray(node)) {
		for (const item of node) {
			const match = findFirstVNode(item, predicate);
			if (match) return match;
		}
		return null;
	}
	const element = node as ElementVNode;
	if (predicate(element)) return element;
	if (typeof element.type === 'function') {
		return findFirstVNode((element.type as (props: unknown) => unknown)(element.props), predicate);
	}
	if (element.props && 'children' in element.props) {
		return findFirstVNode(element.props.children, predicate);
	}
	return null;
};

const findAllVNodes = (
	node: unknown,
	predicate: (candidate: ElementVNode) => boolean,
): ElementVNode[] => {
	if (!node || typeof node !== 'object') return [];
	if (Array.isArray(node)) {
		return node.flatMap((item) => findAllVNodes(item, predicate));
	}
	const element = node as ElementVNode;
	const matches = predicate(element) ? [element] : [];
	if (typeof element.type === 'function') {
		matches.push(
			...findAllVNodes((element.type as (props: unknown) => unknown)(element.props), predicate),
		);
		return matches;
	}
	if (element.props && 'children' in element.props) {
		matches.push(...findAllVNodes(element.props.children, predicate));
	}
	return matches;
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

beforeEach(() => {
	ganttHookHarness.states.length = 0;
	ganttHookHarness.refs.length = 0;
	ganttHookHarness.effects.length = 0;
	ganttHookHarness.pendingEffects.length = 0;
	ganttHookHarness.renderCount = 0;
	ganttHookHarness.cursor = 0;
	ganttHookHarness.rerender = null;
});

afterEach(() => {
	for (const effect of ganttHookHarness.effects) {
		effect?.cleanup?.();
	}
	vi.unstubAllGlobals();
});

void test('resolveGanttColumnMetrics shrinks sticky columns below mobile breakpoint and restores desktop defaults otherwise', () => {
	assert.deepEqual(resolveGanttColumnMetrics(375), {
		boardColumnWidth: GANTT_COMPACT_BOARD_COLUMN_WIDTH,
		taskColumnWidth: GANTT_COMPACT_TASK_COLUMN_WIDTH,
		labelColumnWidth: GANTT_COMPACT_BOARD_COLUMN_WIDTH + GANTT_COMPACT_TASK_COLUMN_WIDTH,
		dayColumnWidth: GANTT_COMPACT_DAY_COLUMN_WIDTH,
		isCompact: true,
	});

	for (const width of [GANTT_COMPACT_BREAKPOINT_PX, 1200, 0]) {
		assert.deepEqual(resolveGanttColumnMetrics(width), {
			boardColumnWidth: GANTT_BOARD_COLUMN_WIDTH,
			taskColumnWidth: GANTT_TASK_COLUMN_WIDTH,
			labelColumnWidth: GANTT_LABEL_COLUMN_WIDTH,
			dayColumnWidth: GANTT_DAY_COLUMN_WIDTH,
			isCompact: false,
		});
	}
});

void test('GanttEventRow supports tap, Enter, Space, and Escape toggling for touch tooltips', () => {
	const onToggleTooltip = vi.fn();
	const row = {
		id: 'board::0::event',
		title: 'Mobile Gantt Task',
		color: '#224466',
		startDayIndex: 10,
		spanDays: 4,
		boardLabel: {
			path: 'Boards/Roadmap.md',
			basename: 'Roadmap',
			kanbanColor: '#224466',
		},
	};

	const compactMetrics = resolveGanttColumnMetrics(375);
	const inactiveRoot = GanttEventRow({
		row,
		rowIndex: 0,
		totalDays: 365,
		onOpenBoard: () => undefined,
		todayDayIndex: 12,
		metrics: compactMetrics,
		isTooltipActive: false,
		onToggleTooltip,
	});
	const inactiveBar = findFirstVNode(
		inactiveRoot,
		(vnode) => vnode.type === 'div' && vnode.props.role === 'button',
	);
	assert.isNotNull(inactiveBar);
	assert.strictEqual(inactiveBar?.props['aria-expanded'], false);
	assert.strictEqual(inactiveBar?.props.tabIndex, 0);
	assert.deepEqual(inactiveBar?.props.style, {
		left: '180px',
		width: '72px',
	});

	const inactiveTooltip = findFirstVNode(
		inactiveBar,
		(vnode) =>
			vnode.type === 'div' && getClassTokens(vnode.props.className).includes('pointer-events-none'),
	);
	assert.include(getClassTokens(inactiveTooltip?.props.className), 'opacity-0');
	assert.include(getClassTokens(inactiveTooltip?.props.className), 'group-hover:opacity-100');

	// Escape does nothing when tooltip is inactive.
	inactiveBar?.props.onKeyDown?.({
		key: 'Escape',
		preventDefault: vi.fn(),
		stopPropagation: vi.fn(),
	});
	assert.strictEqual(onToggleTooltip.mock.calls.length, 0);

	const desktopMetrics = resolveGanttColumnMetrics(1200);
	const activeRoot = GanttEventRow({
		row,
		rowIndex: 0,
		totalDays: 365,
		onOpenBoard: () => undefined,
		todayDayIndex: 12,
		metrics: desktopMetrics,
		isTooltipActive: true,
		onToggleTooltip,
	});
	const activeBar = findFirstVNode(
		activeRoot,
		(vnode) => vnode.type === 'div' && vnode.props.role === 'button',
	);
	assert.strictEqual(activeBar?.props['aria-expanded'], true);
	const activeTooltip = findFirstVNode(
		activeBar,
		(vnode) =>
			vnode.type === 'div' && getClassTokens(vnode.props.className).includes('pointer-events-none'),
	);
	assert.include(getClassTokens(activeTooltip?.props.className), 'opacity-100');
	assert.notInclude(getClassTokens(activeTooltip?.props.className), 'opacity-0');

	const clickStop = vi.fn();
	activeBar?.props.onClick?.({ stopPropagation: clickStop });
	assert.strictEqual(clickStop.mock.calls.length, 1);

	const keyPrevent = vi.fn();
	const keyStop = vi.fn();
	activeBar?.props.onKeyDown?.({
		key: 'Enter',
		preventDefault: keyPrevent,
		stopPropagation: keyStop,
	});
	assert.strictEqual(keyPrevent.mock.calls.length, 1);
	assert.strictEqual(keyStop.mock.calls.length, 1);

	const escapePrevent = vi.fn();
	const escapeStop = vi.fn();
	activeBar?.props.onKeyDown?.({
		key: 'Escape',
		preventDefault: escapePrevent,
		stopPropagation: escapeStop,
	});
	assert.strictEqual(escapePrevent.mock.calls.length, 1);
	assert.strictEqual(escapeStop.mock.calls.length, 1);
	assert.deepEqual(onToggleTooltip.mock.calls, [
		['board::0::event'],
		['board::0::event'],
		['board::0::event'],
	]);

	const boardButton = findFirstVNode(activeRoot, (vnode) => vnode.type === 'button');
	assert.isNotNull(boardButton);
	assert.include(getClassTokens(boardButton?.props.className), 'timelink-text-link-btn');
});

void test('GanttYearGrid mounts ResizeObserver once, ignores intra-breakpoint resizes, and scrolls after breakpoint DOM commit', () => {
	const observerState: { callback: (() => void) | null } = { callback: null };
	let observeCalls = 0;
	let disconnectCalls = 0;
	class MockResizeObserver {
		constructor(callback: () => void) {
			observerState.callback = callback;
		}
		observe() {
			observeCalls += 1;
		}
		disconnect() {
			disconnectCalls += 1;
		}
	}
	vi.stubGlobal('ResizeObserver', MockResizeObserver);

	const createYearView = (year: number, todayDayIndex: number | null): GanttYearView => ({
		year,
		totalDays: 365,
		todayDayIndex,
		months: [{ key: `${year}-01`, label: 'JAN', dayCount: 31 }],
		dayCells: Array.from({ length: 365 }, (_, index) => ({
			key: `${year}-d-${index}`,
			label: String((index % 30) + 1),
		})),
		rows: [],
	});

	const containerEl = {
		clientWidth: 375,
		scrollLeft: 0,
	};

	let currentProps: Parameters<typeof GanttYearGrid>[0] = {
		view: createYearView(2026, 330),
		onOpenBoard: () => undefined,
		scrollToTodayRequestKey: 0,
	};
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
				ganttHookHarness.renderCount += 1;
				ganttHookHarness.cursor = 0;
				const root = GanttYearGrid(currentProps);
				assignElementRef(root, containerEl);
			} while (needsRerender);
		} finally {
			isRendering = false;
		}
	};

	ganttHookHarness.rerender = render;
	render();
	flushGanttEffects();

	assert.strictEqual(observeCalls, 1);
	assert.strictEqual(disconnectCalls, 0);
	const expectedCompactScroll = resolveInitialGanttScrollLeft({
		todayDayIndex: 330,
		dayColumnWidth: GANTT_COMPACT_DAY_COLUMN_WIDTH,
		labelColumnWidth: GANTT_COMPACT_BOARD_COLUMN_WIDTH + GANTT_COMPACT_TASK_COLUMN_WIDTH,
		viewportWidth: 375,
		totalDays: 365,
	});
	assert.strictEqual(containerEl.scrollLeft, expectedCompactScroll);

	// Intra-breakpoint resize (< 640px) does not re-render.
	const rendersBeforeCompactResize = ganttHookHarness.renderCount;
	containerEl.clientWidth = 500;
	observerState.callback?.();
	flushGanttEffects();
	assert.strictEqual(ganttHookHarness.renderCount, rendersBeforeCompactResize);

	// Crossing 640px upward re-renders once to desktop metrics, and clicking Today scrolls against desktop metrics.
	containerEl.clientWidth = 900;
	observerState.callback?.();
	flushGanttEffects();
	assert.strictEqual(ganttHookHarness.renderCount, rendersBeforeCompactResize + 1);

	const rendersAfterDesktopCross = ganttHookHarness.renderCount;
	containerEl.clientWidth = 980;
	observerState.callback?.();
	flushGanttEffects();
	assert.strictEqual(ganttHookHarness.renderCount, rendersAfterDesktopCross);

	currentProps = {
		...currentProps,
		scrollToTodayRequestKey: 1,
	};
	render();
	flushGanttEffects();

	assert.strictEqual(observeCalls, 1);
	assert.strictEqual(disconnectCalls, 0);
	const expectedDesktopScroll = resolveInitialGanttScrollLeft({
		todayDayIndex: 330,
		dayColumnWidth: GANTT_DAY_COLUMN_WIDTH,
		labelColumnWidth: GANTT_LABEL_COLUMN_WIDTH,
		viewportWidth: 980,
		totalDays: 365,
	});
	assert.strictEqual(containerEl.scrollLeft, expectedDesktopScroll);
});

void test('GanttHeader uses Obsidian-safe button classes for navigation and Today actions', () => {
	const root = GanttHeader({
		year: 2026,
		onPrevYear: () => undefined,
		onNextYear: () => undefined,
		onCurrentYear: () => undefined,
	});

	const buttons = findAllVNodes(root, (vnode) => vnode.type === 'button');
	assert.strictEqual(buttons.length, 3);
	assert.include(getClassTokens(buttons[0]?.props.className), 'timelink-gantt-icon-btn');
	assert.include(getClassTokens(buttons[1]?.props.className), 'timelink-gantt-icon-btn');
	assert.include(getClassTokens(buttons[2]?.props.className), 'timelink-gantt-btn');
});

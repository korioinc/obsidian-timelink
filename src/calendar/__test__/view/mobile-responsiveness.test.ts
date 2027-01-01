import { createAllDayEventSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import { CalendarHeader } from '../../_components/calendar-header.tsx';
import { AllDayEventContent } from '../../_components/common/AllDayEventContent.tsx';
import { AllDayEventBar } from '../../_components/day-week/AllDayEventBar.tsx';
import { ListEventRow } from '../../_components/list/ListEventRow.tsx';
import { MorePopover } from '../../_components/month/MorePopover.tsx';
import { MonthMoreIndicator, WeekCell } from '../../_components/month/WeekCell.tsx';
import { TimeLinkCalendarView } from '../../view.tsx';
import { DayWeekCalendar } from '../../view/day-week-calendar.tsx';
import { ListCalendar } from '../../view/list-calendar.tsx';
import { MonthCalendar } from '../../view/month-calendar.tsx';
import { WorkspaceLeaf, type App } from 'obsidian';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

const hookHarness = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	memos: [] as Array<{ deps: unknown[]; value: unknown }>,
	effects: [] as Array<() => void | (() => void)>,
	cursor: 0,
	reset() {
		this.states.length = 0;
		this.refs.length = 0;
		this.memos.length = 0;
		this.effects.length = 0;
		this.cursor = 0;
	},
}));

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const index = hookHarness.cursor++;
		if (!(index in hookHarness.states)) {
			hookHarness.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		return [
			hookHarness.states[index] as T,
			(next: T | ((prev: T) => T)) => {
				const prev = hookHarness.states[index] as T;
				hookHarness.states[index] =
					typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			},
		] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = hookHarness.cursor++;
		if (!(index in hookHarness.refs)) {
			hookHarness.refs[index] = { current: initialValue };
		}
		return hookHarness.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useMemo: <T>(factory: () => T) => factory(),
	useEffect: (effect: () => void | (() => void)) => {
		hookHarness.effects.push(effect);
	},
}));

type ElementVNode = {
	type: unknown;
	props: {
		type?: string;
		className?: string;
		title?: string;
		children?: unknown;
		onPointerDown?: (event: unknown) => void;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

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
	if (element.props && 'children' in element.props) {
		return findFirstVNode(element.props.children, predicate);
	}
	return null;
};

void test('AllDayEventBar applies touch-safe resize handle and forwards pointerId and target element', () => {
	const onResizeStart = vi.fn();
	const segment = createAllDayEventSegment({ taskEvent: true });
	const allDayNode = AllDayEventBar({
		placement: {
			segment,
			weekRow: 0,
			columnStart: 1,
			spanInWeek: 1,
			isSpanStart: true,
			isSpanEnd: true,
			isActualEnd: true,
		},
		draggingId: null,
		onDragStart: () => undefined,
		onDragEnd: () => undefined,
		onEventClick: () => undefined,
		onResizeStart,
		onToggleCompleted: () => undefined,
	}) as unknown as ElementVNode;

	assert.includeMembers(getClassTokens(allDayNode.props.className), [
		'h-[20px]',
		'self-start',
		'text-[10px]',
		'sm:text-[11px]',
	]);

	const allDayContentVNode = findFirstVNode(
		allDayNode,
		(vnode) => vnode.type === AllDayEventContent,
	);
	assert.isNotNull(allDayContentVNode);
	const renderedAllDayContent = AllDayEventContent(
		allDayContentVNode?.props as unknown as Parameters<typeof AllDayEventContent>[0],
	);
	const allDayCheckbox = findFirstVNode(
		renderedAllDayContent,
		(vnode) => vnode.type === 'input' && vnode.props.type === 'checkbox',
	);
	assert.isNotNull(allDayCheckbox);
	assert.include(getClassTokens(allDayCheckbox?.props.className), 'timelink-task-checkbox');

	const allDayResizeHandle = findFirstVNode(
		allDayNode,
		(vnode) => vnode.type === 'span' && vnode.props.title === 'Resize',
	);
	assert.isNotNull(allDayResizeHandle);
	const allDayClasses = getClassTokens(allDayResizeHandle?.props.className);
	assert.include(allDayClasses, 'touch-none');
	assert.include(allDayClasses, 'pointer-coarse:w-4');

	allDayResizeHandle?.props.onPointerDown?.({
		isPrimary: false,
		pointerId: 9,
		button: 0,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	});
	assert.strictEqual(onResizeStart.mock.calls.length, 0);

	const handleElement = { tagName: 'SPAN' } as unknown as HTMLElement;
	allDayResizeHandle?.props.onPointerDown?.({
		isPrimary: true,
		pointerId: 11,
		button: 0,
		currentTarget: handleElement,
		stopPropagation: () => undefined,
		preventDefault: () => undefined,
	});
	assert.deepEqual(onResizeStart.mock.calls, [[segment, 11, handleElement]]);
});

void test('CalendarHeader applies Obsidian-safe nav and mobile view-switcher classes', () => {
	const root = CalendarHeader({
		title: '12 / 2026',
		onPrev: () => undefined,
		onNext: () => undefined,
		onToday: () => undefined,
		viewMode: 'month',
		onViewChange: () => undefined,
	}) as unknown as ElementVNode;

	const headerChildren = Array.isArray(root.props.children)
		? (root.props.children as ElementVNode[])
		: [];
	const navGroup = headerChildren[0];
	assert.isDefined(navGroup);
	const navButtons = Array.isArray(navGroup.props.children)
		? (navGroup.props.children as ElementVNode[])
		: [];
	assert.strictEqual(navButtons.length, 3);
	assert.include(getClassTokens(navButtons[0]?.props.className), 'timelink-calendar-nav-icon-btn');
	assert.include(getClassTokens(navButtons[1]?.props.className), 'timelink-calendar-nav-icon-btn');
	assert.include(getClassTokens(navButtons[2]?.props.className), 'timelink-calendar-nav-btn');

	const viewSwitcher = headerChildren[2];
	assert.isDefined(viewSwitcher);
	const switcherClasses = getClassTokens(viewSwitcher.props.className);
	assert.include(switcherClasses, 'w-full');
	assert.include(switcherClasses, 'sm:w-auto');

	const buttons = Array.isArray(viewSwitcher.props.children)
		? (viewSwitcher.props.children as ElementVNode[])
		: [];
	assert.strictEqual(buttons.length, 4);
	for (const button of buttons) {
		const classes = getClassTokens(button.props.className);
		assert.include(classes, 'timelink-calendar-view-btn');
		assert.include(classes, 'min-w-0');
		assert.include(classes, 'flex-1');
		assert.include(classes, 'sm:flex-none');
	}
});

void test('ListEventRow uses Obsidian-safe list checkbox classes', () => {
	const root = ListEventRow({
		segment: createAllDayEventSegment({ taskEvent: true, title: 'List task' }),
		kind: 'all-day',
		onClick: () => undefined,
		onToggleCompleted: () => undefined,
	});

	const checkbox = findFirstVNode(
		root,
		(vnode) => vnode.type === 'input' && vnode.props.type === 'checkbox',
	);
	assert.isNotNull(checkbox);
	assert.includeMembers(getClassTokens(checkbox?.props.className), [
		'timelink-task-checkbox',
		'timelink-task-checkbox--list',
	]);
});

void test('TimeLinkCalendarView uses standard calendar-days Lucide icon', () => {
	const view = new TimeLinkCalendarView(new WorkspaceLeaf(), { app: {} as App });
	assert.strictEqual(view.getIcon(), 'calendar-days');
});

void test('DayWeekCalendar and ListCalendar use min-h-0 flex-1 root containers instead of h-full', () => {
	const baseProps = {
		app: {} as App,
		events: [],
		onOpenNote: () => undefined,
		onSaveEvent: () => Promise.resolve(true),
		onDeleteEvent: () => Promise.resolve(true),
		onMoveEvent: () => Promise.resolve(true),
		onCreateEvent: () => Promise.resolve(true),
		initialDate: new Date(2026, 11, 3),
		now: new Date(2026, 11, 3),
	};

	for (const mode of ['week', 'day'] as const) {
		hookHarness.reset();
		const root = DayWeekCalendar({ ...baseProps, mode }) as unknown as ElementVNode;
		const classes = getClassTokens(root.props.className);
		assert.includeMembers(classes, ['flex', 'min-h-0', 'flex-1', 'flex-col']);
		assert.notInclude(classes, 'h-full');
	}

	hookHarness.reset();
	const listRoot = ListCalendar(baseProps) as unknown as ElementVNode;
	const listClasses = getClassTokens(listRoot.props.className);
	assert.includeMembers(listClasses, ['flex', 'min-h-0', 'flex-1', 'flex-col']);
	assert.notInclude(listClasses, 'h-full');
});

void test('MonthMoreIndicator uses compact mobile sizing and WeekCell / MorePopover survive missing ResizeObserver', () => {
	const indicatorWrapper = MonthMoreIndicator({
		hiddenCount: 2,
		dateKey: '2026-12-03',
		gridRow: 2,
		columnIndex: 4,
		onMoreClick: () => undefined,
	}) as unknown as ElementVNode;
	assert.includeMembers(getClassTokens(indicatorWrapper.props.className), [
		'mx-0.5',
		'px-0.5',
		'sm:mx-1',
		'sm:px-1',
	]);
	const indicatorTrigger = indicatorWrapper.props.children as ElementVNode;
	assert.includeMembers(getClassTokens(indicatorTrigger.props.className), [
		'text-[10px]',
		'sm:text-[11px]',
	]);

	vi.stubGlobal('ResizeObserver', undefined);
	try {
		hookHarness.reset();
		const weekCells = Array.from({ length: 7 }, (_, index) => {
			const date = new Date(2026, 10, 29 + index);
			return {
				date,
				inMonth: date.getMonth() === 11,
				key: `2026-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
			};
		});
		const weekCellVNode = WeekCell({
			weekStartIndex: 0,
			weekEndIndex: 6,
			weekCells,
			eventSegments: [],
			now: new Date(2026, 11, 3),
			anchorDateKey: null,
			isSelecting: false,
			draggingId: null,
			onDateClick: () => undefined,
			onSelectionStart: () => undefined,
			onSelectionHover: () => undefined,
			onDragStart: () => undefined,
			onDragEnd: () => undefined,
			onEventClick: () => undefined,
			onResizeStart: () => undefined,
			onToggleCompleted: () => undefined,
			onMoreClick: () => undefined,
		}) as unknown as ElementVNode;
		const eventsLayer = (weekCellVNode.props.children as ElementVNode[])[1];
		const mockRect = () => ({ top: 0, bottom: 120, left: 0, right: 320, width: 320, height: 120 });
		const containerRef = (weekCellVNode as unknown as { ref?: (el: unknown) => void }).ref;
		const eventsRef = (eventsLayer as unknown as { ref?: (el: unknown) => void }).ref;
		containerRef?.({ getBoundingClientRect: mockRect });
		eventsRef?.({ getBoundingClientRect: mockRect });
		assert.doesNotThrow(() => {
			for (const effect of hookHarness.effects) effect();
		});

		hookHarness.reset();
		const dayGridRef = {
			current: {
				querySelector: () => null,
				getBoundingClientRect: mockRect,
				ownerDocument: {
					defaultView: {
						addEventListener: () => undefined,
						removeEventListener: () => undefined,
					},
				},
			} as unknown as HTMLDivElement,
		};
		MorePopover({
			moreMenu: { dateKey: '2026-12-03' },
			moreMenuEvents: [],
			dayGridRef,
			onClose: () => undefined,
			onEventClick: () => undefined,
			onDragStartFromPopover: () => undefined,
			onDragEnd: () => undefined,
			onToggleCompleted: () => undefined,
		});
		assert.doesNotThrow(() => {
			for (const effect of hookHarness.effects) effect();
		});
	} finally {
		vi.unstubAllGlobals();
	}
});

void test('MonthCalendar applies timelink-month-grid sizing and MorePopover clamps inside scrolled viewport', () => {
	hookHarness.reset();
	const monthRoot = MonthCalendar({
		app: {} as App,
		events: [],
		onOpenNote: () => undefined,
		onSaveEvent: () => Promise.resolve(true),
		onDeleteEvent: () => Promise.resolve(true),
		onMoveEvent: () => Promise.resolve(true),
		onCreateEvent: () => Promise.resolve(true),
		initialDate: new Date(2027, 0, 1),
		now: new Date(2027, 0, 1),
	}) as unknown as ElementVNode;

	const gridNode = findFirstVNode(monthRoot, (vnode) =>
		getClassTokens(vnode.props.className).includes('timelink-month-grid'),
	);
	assert.isNotNull(gridNode);
	assert.includeMembers(getClassTokens(gridNode?.props.className), [
		'timelink-month-grid',
		'min-h-[700px]',
		'sm:min-h-[580px]',
	]);

	hookHarness.reset();
	const cellEl = {
		getBoundingClientRect: () => ({
			top: 430,
			bottom: 570,
			left: 0,
			right: 160,
			width: 160,
			height: 140,
		}),
	};
	const scrollParentEl = {
		getBoundingClientRect: () => ({
			top: 100,
			bottom: 600,
			left: 0,
			right: 1120,
			width: 1120,
			height: 500,
		}),
	};
	const dayGridRef = {
		current: {
			querySelector: () => cellEl,
			getBoundingClientRect: () => ({
				top: 0,
				bottom: 840,
				left: 0,
				right: 1120,
				width: 1120,
				height: 840,
			}),
			parentElement: scrollParentEl,
			ownerDocument: {
				defaultView: {
					addEventListener: () => undefined,
					removeEventListener: () => undefined,
				},
			},
		} as unknown as HTMLDivElement,
	};
	const events = Array.from({ length: 6 }, (_, index) => {
		const segment = createAllDayEventSegment({ title: `Event ${index}` });
		return { segment, location: segment.location };
	});

	MorePopover({
		moreMenu: { dateKey: '2027-01-03' },
		moreMenuEvents: events,
		dayGridRef,
		onClose: () => undefined,
		onEventClick: () => undefined,
		onDragStartFromPopover: () => undefined,
		onDragEnd: () => undefined,
		onToggleCompleted: () => undefined,
	});
	for (const effect of hookHarness.effects) effect();

	const geometry = hookHarness.states[0] as { top: number; maxHeight: number } | null;
	assert.isNotNull(geometry);
	assert.isAtLeast(geometry?.top ?? 0, 108);
	assert.isAtMost((geometry?.top ?? 0) + (geometry?.maxHeight ?? 0), 592);
});

beforeEach(() => {
	hookHarness.reset();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

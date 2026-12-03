import { createAllDayEventSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import { TimelineHeader } from '../../_components/TimelineHeader.tsx';
import { TimelineUnscheduledTasks } from '../../_components/TimelineUnscheduledTasks.tsx';
import { TIMELINE_VIEW_ICON } from '../../constants.ts';
import { TimeLinkTimelineView } from '../../view.tsx';
import { TimelineDayView } from '../../view/timeline-day-view.tsx';
import { WorkspaceLeaf, type App } from 'obsidian';
import { assert, test, vi } from 'vitest';

const timelineHookHarness = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	cursor: 0,
	reset() {
		this.states.length = 0;
		this.refs.length = 0;
		this.cursor = 0;
	},
}));

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const index = timelineHookHarness.cursor++;
		if (!(index in timelineHookHarness.states)) {
			timelineHookHarness.states[index] =
				typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		return [
			timelineHookHarness.states[index] as T,
			(next: T | ((prev: T) => T)) => {
				const prev = timelineHookHarness.states[index] as T;
				timelineHookHarness.states[index] =
					typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			},
		] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = timelineHookHarness.cursor++;
		if (!(index in timelineHookHarness.refs)) {
			timelineHookHarness.refs[index] = { current: initialValue };
		}
		return timelineHookHarness.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useMemo: <T>(factory: () => T) => factory(),
	useEffect: () => undefined,
}));

type ElementVNode = {
	type: unknown;
	props: {
		type?: string;
		role?: string;
		className?: string;
		children?: unknown;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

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

void test('TimelineUnscheduledTasks applies Obsidian-safe unscheduled task checkbox classes', () => {
	const root = TimelineUnscheduledTasks({
		tasks: [createAllDayEventSegment({ taskEvent: true, title: 'Unscheduled task' })],
		isOpen: true,
		onToggle: () => undefined,
		onEventClick: () => undefined,
		onToggleCompleted: () => undefined,
	});

	const checkbox = findAllVNodes(
		root,
		(vnode) => vnode.type === 'input' && vnode.props.type === 'checkbox',
	)[0];
	assert.isDefined(checkbox);
	assert.includeMembers(getClassTokens(checkbox?.props.className), [
		'timelink-task-checkbox',
		'timelink-task-checkbox--unscheduled',
	]);
});

void test('TimelineHeader renders coarse-pointer touch sizing on navigation icon buttons', () => {
	const root = TimelineHeader({
		title: '2026-12-03',
		onPrev: () => undefined,
		onNext: () => undefined,
		onToday: () => undefined,
	});

	const navButtons = findAllVNodes(
		root,
		(vnode) => vnode.type === 'div' && vnode.props.role === 'button',
	);
	assert.strictEqual(navButtons.length, 3);
	for (const button of navButtons) {
		assert.includeMembers(getClassTokens(button.props.className), [
			'pointer-coarse:h-8',
			'pointer-coarse:w-8',
		]);
	}
});

void test('TimeLinkTimelineView uses standard calendar-check Lucide icon and TimelineDayView uses min-h-0 flex-1 root', () => {
	assert.strictEqual(TIMELINE_VIEW_ICON, 'calendar-check');
	const view = new TimeLinkTimelineView(new WorkspaceLeaf(), { app: {} as App });
	assert.strictEqual(view.getIcon(), 'calendar-check');

	timelineHookHarness.reset();
	const dayRoot = TimelineDayView({
		app: {} as App,
		events: [],
		onOpenNote: () => undefined,
		onSaveEvent: () => Promise.resolve(true),
		onDeleteEvent: () => Promise.resolve(true),
		onMoveEvent: () => Promise.resolve(true),
		onCreateEvent: () => Promise.resolve(true),
		currentDate: new Date(2026, 11, 3),
		now: new Date(2026, 11, 3),
	}) as unknown as ElementVNode;
	const rootClasses = getClassTokens(dayRoot.props.className);
	assert.includeMembers(rootClasses, ['flex', 'min-h-0', 'flex-1', 'flex-col']);
	assert.notInclude(rootClasses, 'h-full');
});

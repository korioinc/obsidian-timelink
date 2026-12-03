import { TimedEventCard } from '../../time-grid/TimedEventCard.tsx';
import { createTimedEventSegment } from '../helpers/event-factories.ts';
import { assert, test } from 'vitest';

type ElementVNode = {
	type: unknown;
	props: {
		type?: string;
		className?: string;
		title?: string;
		children?: unknown;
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

void test('TimedEventCard applies Obsidian-safe task checkbox and coarse touch resize handle', () => {
	const timedNode = TimedEventCard({
		placement: {
			segment: createTimedEventSegment({ taskEvent: true }),
			dayOffset: 0,
			startMinutes: 600,
			endMinutes: 660,
			column: 0,
			columnCount: 1,
		},
		visualTop: 100,
		visualHeight: 40,
		left: 0,
		width: 100,
		eventColor: '#3b82f6',
		isDraggingEvent: false,
		draggable: true,
		startLabel: '10:00',
		endLabel: '11:00',
		onEventClick: () => undefined,
		onToggleCompleted: () => undefined,
		onTimedResizeStart: () => undefined,
		onTimedEventDragStart: () => undefined,
		onTimedEventDragEnd: () => undefined,
	});

	const timedCheckbox = findFirstVNode(
		timedNode,
		(vnode) => vnode.type === 'input' && vnode.props.type === 'checkbox',
	);
	assert.isNotNull(timedCheckbox);
	assert.include(getClassTokens(timedCheckbox?.props.className), 'timelink-task-checkbox');

	const timedResizeHandle = findFirstVNode(
		timedNode,
		(vnode) => vnode.type === 'span' && vnode.props.title === 'Resize',
	);
	assert.isNotNull(timedResizeHandle);
	const timedClasses = getClassTokens(timedResizeHandle?.props.className);
	assert.include(timedClasses, 'touch-none');
	assert.include(timedClasses, 'pointer-coarse:h-3');
});

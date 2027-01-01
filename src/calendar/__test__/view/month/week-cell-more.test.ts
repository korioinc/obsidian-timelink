import { MonthMoreIndicator } from '../../../_components/month/WeekCell.tsx';
import { getWeekGridRowLayout } from '../../../utils/month-week-layout.ts';
import { assert, test, vi } from 'vitest';

type MockDomEvent = {
	key?: string;
	preventDefault: () => void;
	stopPropagation: () => void;
};

type IndicatorSpanVNode = {
	type: unknown;
	props: {
		role?: string;
		tabIndex?: number;
		className?: string;
		children?: unknown;
		onPointerDown?: (event: MockDomEvent) => void;
		onClick?: (event: MockDomEvent) => void;
		onKeyDown?: (event: MockDomEvent) => void;
	};
};

type IndicatorWrapperVNode = {
	type: unknown;
	props: {
		className?: string;
		style?: {
			gridRow?: number;
			gridColumn?: string;
		};
		children?: IndicatorSpanVNode;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

const flattenText = (children: unknown): string => {
	if (typeof children === 'string' || typeof children === 'number') {
		return String(children);
	}
	if (Array.isArray(children)) {
		return children.map(flattenText).join('');
	}
	return '';
};

const createMockEvent = (key?: string) => {
	const preventDefault = vi.fn();
	const stopPropagation = vi.fn();
	return {
		event: { key, preventDefault, stopPropagation },
		preventDefault,
		stopPropagation,
	};
};

void test('getWeekGridRowLayout preserves fixed event tracks when there is no overflow', () => {
	assert.deepEqual(getWeekGridRowLayout(4, 2, false), {
		gridTemplateRows: 'repeat(2, 20px)',
		moreRowGridRow: 2,
	});
	assert.deepEqual(getWeekGridRowLayout(4, 0, false), {
		gridTemplateRows: 'repeat(1, 20px)',
		moreRowGridRow: 1,
	});
});

void test('getWeekGridRowLayout uses minmax(0, 1fr) for the bottom overflow row', () => {
	assert.deepEqual(getWeekGridRowLayout(3, 5, true), {
		gridTemplateRows: 'repeat(3, 20px) minmax(0, 1fr)',
		moreRowGridRow: 4,
	});
	assert.deepEqual(getWeekGridRowLayout(1, 3, true), {
		gridTemplateRows: 'repeat(1, 20px) minmax(0, 1fr)',
		moreRowGridRow: 2,
	});
	assert.deepEqual(getWeekGridRowLayout(0, 3, true), {
		gridTemplateRows: 'minmax(0, 1fr)',
		moreRowGridRow: 1,
	});
});

void test('MonthMoreIndicator renders bottom-pinned span trigger and handles pointer/keyboard events', () => {
	const onMoreClick = vi.fn();
	const wrapper = MonthMoreIndicator({
		hiddenCount: 2,
		dateKey: '2026-12-03',
		gridRow: 4,
		columnIndex: 4,
		onMoreClick,
	}) as unknown as IndicatorWrapperVNode;

	assert.strictEqual(wrapper.type, 'div');
	const wrapperClasses = getClassTokens(wrapper.props.className);
	assert.include(wrapperClasses, 'items-end');
	assert.include(wrapperClasses, 'h-full');
	assert.include(wrapperClasses, 'pb-1');
	assert.include(wrapperClasses, 'pointer-events-none');
	assert.deepEqual(wrapper.props.style, {
		gridRow: 4,
		gridColumn: '5 / span 1',
	});

	const trigger = wrapper.props.children;
	assert.isDefined(trigger);
	assert.strictEqual(trigger.type, 'span');
	assert.notStrictEqual(trigger.type, 'button');
	assert.strictEqual(trigger.props.role, 'button');
	assert.strictEqual(trigger.props.tabIndex, 0);
	assert.include(getClassTokens(trigger.props.className), 'pointer-events-auto');
	assert.strictEqual(flattenText(trigger.props.children), '+2 more');

	const pointerDown = createMockEvent();
	trigger.props.onPointerDown?.(pointerDown.event);
	assert.strictEqual(pointerDown.stopPropagation.mock.calls.length, 1);
	assert.strictEqual(onMoreClick.mock.calls.length, 0);

	const click = createMockEvent();
	trigger.props.onClick?.(click.event);
	assert.strictEqual(click.stopPropagation.mock.calls.length, 1);
	assert.deepEqual(onMoreClick.mock.calls, [['2026-12-03']]);

	const enter = createMockEvent('Enter');
	trigger.props.onKeyDown?.(enter.event);
	assert.strictEqual(enter.preventDefault.mock.calls.length, 1);
	assert.strictEqual(enter.stopPropagation.mock.calls.length, 1);
	assert.deepEqual(onMoreClick.mock.calls, [['2026-12-03'], ['2026-12-03']]);

	const space = createMockEvent(' ');
	trigger.props.onKeyDown?.(space.event);
	assert.strictEqual(space.preventDefault.mock.calls.length, 1);
	assert.strictEqual(space.stopPropagation.mock.calls.length, 1);
	assert.deepEqual(onMoreClick.mock.calls, [['2026-12-03'], ['2026-12-03'], ['2026-12-03']]);

	const escape = createMockEvent('Escape');
	trigger.props.onKeyDown?.(escape.event);
	assert.strictEqual(escape.preventDefault.mock.calls.length, 0);
	assert.strictEqual(escape.stopPropagation.mock.calls.length, 0);
	assert.strictEqual(onMoreClick.mock.calls.length, 3);
});

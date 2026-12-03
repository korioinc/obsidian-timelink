import { createAllDayEventSegment } from '../../../../shared/__test__/helpers/event-factories.ts';
import { AllDayEventBar } from '../../../_components/day-week/AllDayEventBar.tsx';
import { getMonthAllDayMarginClass } from '../../../_components/month/WeekCell.tsx';
import { assert, test } from 'vitest';

type PlacementLike = {
	spanInWeek: number;
	isSpanStart: boolean;
	isSpanEnd: boolean;
};

void test('getMonthAllDayMarginClass returns symmetric margin for single-day placement', () => {
	const placement: PlacementLike = {
		spanInWeek: 1,
		isSpanStart: true,
		isSpanEnd: true,
	};

	assert.strictEqual(getMonthAllDayMarginClass(placement), 'mx-1');
});

void test('getMonthAllDayMarginClass returns left-only margin for span start', () => {
	const placement: PlacementLike = {
		spanInWeek: 3,
		isSpanStart: true,
		isSpanEnd: false,
	};

	assert.strictEqual(getMonthAllDayMarginClass(placement), 'ml-1');
});

void test('getMonthAllDayMarginClass returns right-only margin for span end', () => {
	const placement: PlacementLike = {
		spanInWeek: 3,
		isSpanStart: false,
		isSpanEnd: true,
	};

	assert.strictEqual(getMonthAllDayMarginClass(placement), 'mr-1');
});

void test('getMonthAllDayMarginClass returns no margin for middle span segment', () => {
	const placement: PlacementLike = {
		spanInWeek: 3,
		isSpanStart: false,
		isSpanEnd: false,
	};

	assert.strictEqual(getMonthAllDayMarginClass(placement), '');
});

void test('multi-day 1-day wrapped edge applies correct directional margin and border radius', () => {
	const startEdge = { spanInWeek: 1, isSpanStart: true, isSpanEnd: false };
	const endEdge = { spanInWeek: 1, isSpanStart: false, isSpanEnd: true };

	assert.strictEqual(getMonthAllDayMarginClass(startEdge), 'ml-1');
	assert.strictEqual(getMonthAllDayMarginClass(endEdge), 'mr-1');

	const baseSegment = createAllDayEventSegment(
		{ date: '2026-03-07', endDate: '2026-03-08' },
		{ start: '2026-03-07', end: '2026-03-08', span: 2 },
	);
	const startBar = AllDayEventBar({
		placement: {
			segment: baseSegment,
			weekRow: 0,
			columnStart: 7,
			spanInWeek: 1,
			isSpanStart: true,
			isSpanEnd: false,
			isActualEnd: false,
		},
		draggingId: null,
		marginClassName: getMonthAllDayMarginClass(startEdge),
		onDragStart: () => undefined,
		onDragEnd: () => undefined,
		onEventClick: () => undefined,
		onResizeStart: () => undefined,
		onToggleCompleted: () => undefined,
	}) as { props: { className: string } };
	const endBar = AllDayEventBar({
		placement: {
			segment: baseSegment,
			weekRow: 1,
			columnStart: 1,
			spanInWeek: 1,
			isSpanStart: false,
			isSpanEnd: true,
			isActualEnd: true,
		},
		draggingId: null,
		marginClassName: getMonthAllDayMarginClass(endEdge),
		onDragStart: () => undefined,
		onDragEnd: () => undefined,
		onEventClick: () => undefined,
		onResizeStart: () => undefined,
		onToggleCompleted: () => undefined,
	}) as { props: { className: string } };

	assert.include(startBar.props.className, 'rounded-l-md');
	assert.include(startBar.props.className, 'ml-1');
	assert.notInclude(startBar.props.className, 'rounded-r-md');
	assert.include(endBar.props.className, 'rounded-r-md');
	assert.include(endBar.props.className, 'mr-1');
	assert.notInclude(endBar.props.className, 'rounded-l-md');
});

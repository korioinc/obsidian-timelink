import {
	createAllDayEventSegment as createSegment,
	createTimedEventSegment,
} from '../../../shared/__test__/helpers/event-factories.ts';
import {
	deriveDragAndResizeState,
	getShiftedDateRange,
} from '../../services/interaction/derivers.ts';
import { assert, test } from 'vitest';

const indexByDateKey = new Map([
	['2026-03-01', 0],
	['2026-03-02', 1],
	['2026-03-03', 2],
	['2026-03-04', 3],
	['2026-03-05', 4],
	['2026-03-06', 5],
	['2026-03-07', 6],
]);

void test('deriveDragAndResizeState calculates dragRange and dragHoverIndex for all-day drag', () => {
	const dragging = createSegment(
		{ date: '2026-03-01', endDate: '2026-03-02' },
		{ start: '2026-03-01', end: '2026-03-02', span: 2 },
	);
	const state = deriveDragAndResizeState(dragging, '2026-03-04', null, null, indexByDateKey);

	assert.deepEqual(state.dragRange, { start: '2026-03-04', end: '2026-03-05' });
	assert.strictEqual(state.dragHoverIndex, 3);
	assert.strictEqual(state.resizeRange, null);
});

void test('deriveDragAndResizeState treats next-day midnight as exclusive for timed drag range', () => {
	const dragging = createTimedEventSegment(
		{
			date: '2026-06-05',
			startTime: '21:00',
			endDate: '2026-06-06',
			endTime: '00:00',
		},
		{ start: '2026-06-05', end: '2026-06-05', span: 1 },
	);
	const state = deriveDragAndResizeState(dragging, '2026-06-08', null, null, indexByDateKey);

	assert.deepEqual(state.dragRange, { start: '2026-06-08', end: '2026-06-08' });
});

void test('deriveDragAndResizeState keeps after-midnight timed drag range across days', () => {
	const dragging = createTimedEventSegment(
		{
			date: '2026-06-05',
			startTime: '21:00',
			endDate: '2026-06-06',
			endTime: '01:00',
		},
		{ start: '2026-06-05', end: '2026-06-06', span: 2 },
	);
	const state = deriveDragAndResizeState(dragging, '2026-06-08', null, null, indexByDateKey);

	assert.deepEqual(state.dragRange, { start: '2026-06-08', end: '2026-06-09' });
});

void test('deriveDragAndResizeState clamps resize end when hover date is before start', () => {
	const resizing = createSegment(
		{ date: '2026-03-03' },
		{ start: '2026-03-03', end: '2026-03-03' },
	);
	const state = deriveDragAndResizeState(null, null, resizing, '2026-03-01', indexByDateKey);

	assert.strictEqual(state.dragRange, null);
	assert.strictEqual(state.dragHoverIndex, null);
	assert.deepEqual(state.resizeRange, { start: '2026-03-03', end: '2026-03-03' });
});

void test('deriveDragAndResizeState returns null hover index when date key is not in map', () => {
	const dragging = createSegment(
		{ date: '2026-03-01' },
		{ start: '2026-03-01', end: '2026-03-01' },
	);
	const state = deriveDragAndResizeState(dragging, '2026-04-01', null, null, indexByDateKey);

	assert.strictEqual(state.dragHoverIndex, null);
});

void test('deriveDragAndResizeState clamps overnight timed resize preview end to next day', () => {
	const resizing = createTimedEventSegment(
		{
			date: '2026-06-12',
			startTime: '22:00',
			endDate: '2026-06-13',
			endTime: '01:00',
		},
		{ start: '2026-06-12', end: '2026-06-13', span: 2 },
	);
	const state = deriveDragAndResizeState(null, null, resizing, '2026-06-12', indexByDateKey);

	assert.deepEqual(state.resizeRange, { start: '2026-06-12', end: '2026-06-13' });
});

void test('getShiftedDateRange keeps span while moving to target start key', () => {
	const shifted = getShiftedDateRange('2026-03-03', '2026-03-05', '2026-03-10');
	assert.deepEqual(shifted, { start: '2026-03-10', end: '2026-03-12' });
});

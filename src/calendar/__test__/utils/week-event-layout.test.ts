import { createAllDayEventSegment as createSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import { getWeekEventLayout } from '../../utils/week-event-layout.ts';
import { assert, test } from 'vitest';

const buildWeekSegments = () => [
	createSegment(
		{ title: 'D', date: '2026-03-02', endDate: '2026-03-02' },
		{
			id: 'D',
			startIndex: 1,
			endIndex: 1,
			span: 1,
			actualStart: '2026-03-02',
			actualEnd: '2026-03-02',
		},
	),
	createSegment(
		{ title: 'A', date: '2026-03-01', endDate: '2026-03-03' },
		{
			id: 'A',
			startIndex: 0,
			endIndex: 2,
			span: 3,
			actualStart: '2026-03-01',
			actualEnd: '2026-03-03',
		},
	),
	createSegment(
		{ title: 'B', date: '2026-03-01', endDate: '2026-03-01' },
		{
			id: 'B',
			startIndex: 0,
			endIndex: 0,
			span: 1,
			actualStart: '2026-03-01',
			actualEnd: '2026-03-01',
		},
	),
	createSegment(
		{ title: 'C', date: '2026-03-03', endDate: '2026-03-03' },
		{
			id: 'C',
			startIndex: 2,
			endIndex: 2,
			span: 1,
			actualStart: '2026-03-03',
			actualEnd: '2026-03-03',
		},
	),
	createSegment(
		{ title: 'E', date: '2026-03-04', endDate: '2026-03-04' },
		{
			id: 'E',
			startIndex: 3,
			endIndex: 3,
			span: 1,
			actualStart: '2026-03-04',
			actualEnd: '2026-03-04',
		},
	),
];

void test('getWeekEventLayout preserves first-available row placement as intervals expire', () => {
	const layout = getWeekEventLayout(buildWeekSegments(), 0, 6, 4);
	const allPlacements = [...layout.multiDayPlacements, ...layout.singleDayPlacements];
	const rowsById = allPlacements
		.map((item) => [item.segment.id, item.weekRow] as const)
		.sort(([left], [right]) => left.localeCompare(right));

	assert.strictEqual(layout.weekRowCount, 2);
	assert.deepEqual(rowsById, [
		['A', 0],
		['B', 1],
		['C', 1],
		['D', 1],
		['E', 0],
	]);
});

void test('getWeekEventLayout treats out-of-range start times as unscheduled for ordering', () => {
	const validTimed = createSegment(
		{ title: 'valid', allDay: false, date: '2026-03-01', startTime: '09:00' },
		{ id: 'valid', startIndex: 0, endIndex: 0, span: 1 },
	);
	const invalidTimed = createSegment(
		{ title: 'invalid', allDay: false, date: '2026-03-01', startTime: '25:00' },
		{ id: 'invalid', startIndex: 0, endIndex: 0, span: 1 },
	);

	const layout = getWeekEventLayout([invalidTimed, validTimed], 0, 6, 4);
	const allPlacements = [...layout.multiDayPlacements, ...layout.singleDayPlacements];
	const rowsById = allPlacements
		.map((item) => [item.segment.id, item.weekRow] as const)
		.sort(([left], [right]) => left.localeCompare(right));

	assert.deepEqual(rowsById, [
		['invalid', 1],
		['valid', 0],
	]);
});

void test('getWeekEventLayout hides all items when rowCapacity <= 0 and honors actualStart/actualEnd edge flags', () => {
	const clipped = createSegment(
		{ title: 'clipped', date: '2026-02-28', endDate: '2026-03-04' },
		{
			id: 'clipped',
			start: '2026-03-01',
			end: '2026-03-03',
			actualStart: '2026-02-28',
			actualEnd: '2026-03-04',
			startIndex: 0,
			endIndex: 2,
			span: 3,
		},
	);

	const visible = getWeekEventLayout([clipped], 0, 6, 2);
	assert.strictEqual(visible.multiDayPlacements[0]?.isSpanStart, false);
	assert.strictEqual(visible.multiDayPlacements[0]?.isSpanEnd, false);
	assert.strictEqual(visible.multiDayPlacements[0]?.isActualEnd, false);

	const zeroCapacity = getWeekEventLayout([clipped], 0, 6, 0);
	assert.strictEqual(zeroCapacity.multiDayPlacements.length, 0);
	assert.strictEqual(zeroCapacity.singleDayPlacements.length, 0);
	assert.strictEqual(zeroCapacity.hiddenCountsByDay[0], 1);
	assert.strictEqual(zeroCapacity.hiddenCountsByDay[1], 1);
	assert.strictEqual(zeroCapacity.hiddenCountsByDay[2], 1);
	assert.strictEqual(zeroCapacity.hiddenCountsByDay[3], 0);
});

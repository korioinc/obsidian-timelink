import { createAllDayEventSegment as createSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import type { EventSegment, WeekDayKey } from '../../types.ts';
import { EVENT_ROW_GAP, EVENT_ROW_HEIGHT } from '../../utils/month-calendar-utils.ts';
import {
	calculateMonthWeekRowCapacities,
	MONTH_MORE_ROW_MIN_HEIGHT,
	resolveMonthWeekVisibleLayout,
} from '../../utils/month-week-layout.ts';
import { assert, test } from 'vitest';

const WEEK_DAYS: readonly WeekDayKey[] = [0, 1, 2, 3, 4, 5, 6];

const makeSegment = (id: string, startIndex: number, endIndex: number): EventSegment => {
	const startDay = String(startIndex + 1).padStart(2, '0');
	const endDay = String(endIndex + 1).padStart(2, '0');
	return createSegment(
		{ title: id, date: `2027-01-${startDay}`, endDate: `2027-01-${endDay}` },
		{
			id,
			start: `2027-01-${startDay}`,
			end: `2027-01-${endDay}`,
			actualStart: `2027-01-${startDay}`,
			actualEnd: `2027-01-${endDay}`,
			startIndex,
			endIndex,
			span: endIndex - startIndex + 1,
		},
	);
};

const createSeededRandom = (seed: number) => {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x100000000;
	};
};

void test('calculateMonthWeekRowCapacities reserves exact more-row height instead of a full event track', () => {
	assert.deepEqual(calculateMonthWeekRowCapacities(0), {
		maxRowsWithoutOverflow: 0,
		maxEventRowsWithOverflow: 0,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(18), {
		maxRowsWithoutOverflow: 0,
		maxEventRowsWithOverflow: 0,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(20), {
		maxRowsWithoutOverflow: 1,
		maxEventRowsWithOverflow: 0,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(40), {
		maxRowsWithoutOverflow: 1,
		maxEventRowsWithOverflow: 1,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(62), {
		maxRowsWithoutOverflow: 2,
		maxEventRowsWithOverflow: 2,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(84), {
		maxRowsWithoutOverflow: 3,
		maxEventRowsWithOverflow: 3,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(86), {
		maxRowsWithoutOverflow: 4,
		maxEventRowsWithOverflow: 3,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(106), {
		maxRowsWithoutOverflow: 4,
		maxEventRowsWithOverflow: 4,
	});
	assert.deepEqual(calculateMonthWeekRowCapacities(109), {
		maxRowsWithoutOverflow: 5,
		maxEventRowsWithOverflow: 4,
	});
});

void test('resolveMonthWeekVisibleLayout keeps last-row events on non-overflowing days instead of showing +1 more', () => {
	const segments = [
		makeSegment('sun-1', 0, 0),
		makeSegment('sun-2', 0, 0),
		makeSegment('sun-3', 0, 0),
		makeSegment('mon-1', 1, 1),
		makeSegment('mon-2', 1, 1),
	];

	const resolved = resolveMonthWeekVisibleLayout(
		segments,
		0,
		6,
		calculateMonthWeekRowCapacities(50),
	);

	assert.strictEqual(resolved.hasOverflow, true);
	assert.strictEqual(resolved.moreRowGridRow, 2);
	assert.strictEqual(resolved.gridTemplateRows, 'repeat(1, 20px) minmax(0, 1fr)');
	assert.strictEqual(resolved.layout.hiddenCountsByDay[0], 2);
	assert.strictEqual(resolved.layout.hiddenCountsByDay[1], 0);

	const visibleIds = [
		...resolved.layout.multiDayPlacements,
		...resolved.layout.singleDayPlacements,
	].map((placement) => placement.segment.id);
	assert.includeMembers(visibleIds, ['sun-1', 'mon-1', 'mon-2']);
	assert.notInclude(visibleIds, 'sun-2');
	assert.notInclude(visibleIds, 'sun-3');
});

void test('resolveMonthWeekVisibleLayout hides a last-row multi-day bar when any covered day overflows', () => {
	const segments = [
		makeSegment('span-row-0', 0, 1),
		makeSegment('span-row-1', 0, 1),
		makeSegment('sun-extra', 0, 0),
	];

	const resolved = resolveMonthWeekVisibleLayout(
		segments,
		0,
		6,
		calculateMonthWeekRowCapacities(50),
	);

	assert.strictEqual(resolved.hasOverflow, true);
	assert.strictEqual(resolved.layout.hiddenCountsByDay[0], 2);
	assert.strictEqual(resolved.layout.hiddenCountsByDay[1], 1);
	const visibleIds = [
		...resolved.layout.multiDayPlacements,
		...resolved.layout.singleDayPlacements,
	].map((placement) => placement.segment.id);
	assert.deepEqual(visibleIds, ['span-row-0']);
});

void test('resolveMonthWeekVisibleLayout keeps all event rows when more-row fits directly underneath', () => {
	const segments = [
		makeSegment('a', 0, 0),
		makeSegment('b', 0, 0),
		makeSegment('c', 0, 0),
		makeSegment('d', 0, 0),
	];

	const resolved = resolveMonthWeekVisibleLayout(
		segments,
		0,
		6,
		calculateMonthWeekRowCapacities(62),
	);

	assert.strictEqual(resolved.hasOverflow, true);
	assert.strictEqual(resolved.moreRowGridRow, 3);
	assert.strictEqual(resolved.gridTemplateRows, 'repeat(2, 20px) minmax(0, 1fr)');
	assert.strictEqual(resolved.layout.hiddenCountsByDay[0], 2);
	assert.strictEqual(resolved.layout.singleDayPlacements.length, 2);
});

void test('property: month week capacities and visible layouts preserve conservation and collision invariants across heights and random schedules', () => {
	const random = createSeededRandom(20270101);
	const rowStep = EVENT_ROW_HEIGHT + EVENT_ROW_GAP;

	for (let height = 0; height <= 220; height += 1) {
		const { maxRowsWithoutOverflow, maxEventRowsWithOverflow } =
			calculateMonthWeekRowCapacities(height);

		if (maxRowsWithoutOverflow > 0) {
			const needed =
				maxRowsWithoutOverflow * EVENT_ROW_HEIGHT + (maxRowsWithoutOverflow - 1) * EVENT_ROW_GAP;
			assert.isAtMost(needed, height);
		}
		const oneMoreWithoutOverflow =
			(maxRowsWithoutOverflow + 1) * EVENT_ROW_HEIGHT + maxRowsWithoutOverflow * EVENT_ROW_GAP;
		assert.isAbove(oneMoreWithoutOverflow, height);

		if (height >= MONTH_MORE_ROW_MIN_HEIGHT) {
			const neededWithOverflow = maxEventRowsWithOverflow * rowStep + MONTH_MORE_ROW_MIN_HEIGHT;
			assert.isAtMost(neededWithOverflow, height);
			assert.isAbove((maxEventRowsWithOverflow + 1) * rowStep + MONTH_MORE_ROW_MIN_HEIGHT, height);
		} else {
			assert.strictEqual(maxEventRowsWithOverflow, 0);
		}

		assert.isAtLeast(maxRowsWithoutOverflow - maxEventRowsWithOverflow, 0);
		assert.isAtMost(maxRowsWithoutOverflow - maxEventRowsWithOverflow, 1);
	}

	for (let trial = 0; trial < 400; trial += 1) {
		const availableHeight = Math.floor(random() * 180);
		const capacities = calculateMonthWeekRowCapacities(availableHeight);
		const segmentCount = Math.floor(random() * 14);
		const segments: EventSegment[] = [];

		for (let index = 0; index < segmentCount; index += 1) {
			const startIndex = Math.floor(random() * 7);
			const endIndex = Math.min(6, startIndex + Math.floor(random() * 4));
			segments.push(makeSegment(`t${trial}-e${index}`, startIndex, endIndex));
		}

		const resolved = resolveMonthWeekVisibleLayout(segments, 0, 6, capacities);
		const visiblePlacements = [
			...resolved.layout.multiDayPlacements,
			...resolved.layout.singleDayPlacements,
		];

		for (const dayKey of WEEK_DAYS) {
			const expectedTotal = segments.filter(
				(segment) => segment.startIndex <= dayKey && segment.endIndex >= dayKey,
			).length;
			const covering = visiblePlacements.filter((placement) => {
				const startOffset = placement.columnStart - 1;
				const endOffset = startOffset + placement.spanInWeek - 1;
				return dayKey >= startOffset && dayKey <= endOffset;
			});
			const hiddenCount = resolved.layout.hiddenCountsByDay[dayKey];

			assert.strictEqual(
				covering.length + hiddenCount,
				expectedTotal,
				`trial=${trial} height=${availableHeight} day=${dayKey}`,
			);

			const usedRows = new Set<number>();
			for (const placement of covering) {
				assert.isFalse(
					usedRows.has(placement.weekRow),
					`duplicate row on trial=${trial} day=${dayKey}`,
				);
				usedRows.add(placement.weekRow);
				assert.isBelow(placement.weekRow, capacities.maxRowsWithoutOverflow);
				if (hiddenCount > 0) {
					assert.isTrue(resolved.hasOverflow);
					assert.isBelow(placement.weekRow + 1, resolved.moreRowGridRow);
				}
			}
		}

		if (!resolved.hasOverflow) {
			for (const dayKey of WEEK_DAYS) {
				assert.strictEqual(resolved.layout.hiddenCountsByDay[dayKey], 0);
			}
		}
	}
});

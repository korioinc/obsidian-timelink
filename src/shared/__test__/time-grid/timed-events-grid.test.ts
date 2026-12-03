import { buildTimedDayEntries } from '../../time-grid/timed-events-grid.ts';
import { createTimedEventSegment } from '../helpers/event-factories.ts';
import { assert, test } from 'vitest';

void test('buildTimedDayEntries slices overnight timed event without endDate across affected days', () => {
	const segment = createTimedEventSegment({
		date: '2026-06-12',
		startTime: '20:00',
		endTime: '01:01',
		endDate: undefined,
	});

	const buildForDay = (dayKey: string) =>
		buildTimedDayEntries({
			segments: [segment],
			dayKey,
			dayOffset: 0,
			timedResizing: null,
			timedResizeRange: null,
		}).map((placement) => ({
			startMinutes: placement.startMinutes,
			endMinutes: placement.endMinutes,
		}));

	assert.deepEqual(buildForDay('2026-06-12'), [{ startMinutes: 20 * 60, endMinutes: 24 * 60 }]);
	assert.deepEqual(buildForDay('2026-06-13'), [{ startMinutes: 0, endMinutes: 61 }]);
	assert.deepEqual(buildForDay('2026-06-14'), []);
});

void test('buildTimedDayEntries keeps next-day midnight as an exclusive zero-length tail', () => {
	const segment = createTimedEventSegment({
		date: '2026-06-12',
		endDate: '2026-06-13',
		startTime: '20:00',
		endTime: '00:00',
	});

	const buildForDay = (dayKey: string) =>
		buildTimedDayEntries({
			segments: [segment],
			dayKey,
			dayOffset: 0,
			timedResizing: null,
			timedResizeRange: null,
		});

	assert.deepEqual(
		buildForDay('2026-06-12').map((placement) => ({
			startMinutes: placement.startMinutes,
			endMinutes: placement.endMinutes,
		})),
		[{ startMinutes: 20 * 60, endMinutes: 24 * 60 }],
	);
	assert.deepEqual(buildForDay('2026-06-13'), []);
});

void test('buildTimedDayEntries infers no-endDate midnight tail and hides zero-length next day', () => {
	const segment = createTimedEventSegment({
		date: '2026-06-12',
		endDate: undefined,
		startTime: '20:00',
		endTime: '00:00',
	});

	const buildForDay = (dayKey: string) =>
		buildTimedDayEntries({
			segments: [segment],
			dayKey,
			dayOffset: 0,
			timedResizing: null,
			timedResizeRange: null,
		});

	assert.deepEqual(
		buildForDay('2026-06-12').map((placement) => ({
			startMinutes: placement.startMinutes,
			endMinutes: placement.endMinutes,
		})),
		[{ startMinutes: 20 * 60, endMinutes: 24 * 60 }],
	);
	assert.deepEqual(buildForDay('2026-06-13'), []);
});

void test('buildTimedDayEntries applies timedResizeRange across days while keeping unresized days intact', () => {
	const segment = createTimedEventSegment({
		date: '2026-06-12',
		startTime: '09:00',
		endTime: '10:00',
		endDate: undefined,
	});
	const timedResizeRange = {
		startDateKey: '2026-06-12',
		endDateKey: '2026-06-13',
		startMinutes: 9 * 60,
		endMinutes: 2 * 60,
	};

	const startDayEntries = buildTimedDayEntries({
		segments: [segment],
		dayKey: '2026-06-12',
		dayOffset: 0,
		timedResizing: segment,
		timedResizeRange,
	});
	const nextDayEntries = buildTimedDayEntries({
		segments: [segment],
		dayKey: '2026-06-13',
		dayOffset: 1,
		timedResizing: segment,
		timedResizeRange,
	});

	assert.strictEqual(startDayEntries.length, 1);
	assert.strictEqual(startDayEntries[0]?.startMinutes, 9 * 60);
	assert.strictEqual(startDayEntries[0]?.endMinutes, 24 * 60);
	assert.strictEqual(nextDayEntries.length, 1);
	assert.strictEqual(nextDayEntries[0]?.startMinutes, 0);
	assert.strictEqual(nextDayEntries[0]?.endMinutes, 2 * 60);
});

import { buildEventSegments } from '../../utils/month-event-rows.ts';
import { getWeekEventLayout } from '../../utils/week-event-layout.ts';
import { assert, test } from 'vitest';

const grid = Array.from({ length: 7 }, (_, index) => ({
	date: new Date(2026, 2, index + 1),
	key: `2026-03-0${index + 1}`,
	day: index + 1,
	inMonth: true,
}));

const createEventSegment = (id: string, startIndex: number, endIndex: number) => ({
	id,
	event: {
		title: id,
		allDay: true,
		date: grid[startIndex]?.key ?? '2026-03-01',
		endDate: grid[endIndex]?.key ?? '2026-03-01',
	},
	location: {
		file: { path: `calendar/${id}.md` },
		lineNumber: undefined,
	},
	start: grid[startIndex]?.key ?? '2026-03-01',
	end: grid[endIndex]?.key ?? '2026-03-01',
	span: endIndex - startIndex + 1,
	startIndex,
	endIndex,
});

void test('buildEventSegments preserves actual boundaries when clipped to month grid', () => {
	const segments = buildEventSegments(
		[
			{
				title: 'Cross Month',
				allDay: true,
				date: '2026-02-27',
				endDate: '2026-03-02',
			},
			createEventSegment('inside', 2, 3).event,
		],
		grid,
	);

	assert.strictEqual(segments.length, 2);
	assert.strictEqual(segments[0]?.startIndex, 0);
	assert.strictEqual(segments[0]?.endIndex, 1);
	assert.strictEqual(segments[0]?.actualStart, '2026-02-27');
	assert.strictEqual(segments[0]?.actualEnd, '2026-03-02');
});

void test('getWeekEventLayout packs rows greedily when intervals expire', () => {
	const segments = [
		createEventSegment('D', 1, 1),
		createEventSegment('A', 0, 2),
		createEventSegment('B', 0, 0),
		createEventSegment('C', 2, 2),
		createEventSegment('E', 3, 3),
	];

	const layout = getWeekEventLayout(segments, 0, 6, 4);
	const allPlacements = [...layout.multiDayPlacements, ...layout.singleDayPlacements];
	assert.strictEqual(allPlacements.find((item) => item.segment.id === 'A')?.weekRow, 0);
	assert.strictEqual(allPlacements.find((item) => item.segment.id === 'B')?.weekRow, 1);
	assert.strictEqual(allPlacements.find((item) => item.segment.id === 'D')?.weekRow, 1);
	assert.strictEqual(allPlacements.find((item) => item.segment.id === 'C')?.weekRow, 1);
	assert.strictEqual(allPlacements.find((item) => item.segment.id === 'E')?.weekRow, 0);
});

import type { CalendarEvent, EditableEventResponse } from '../../../shared/event/types';
import { buildListSections } from '../../hooks/use-list-sections.ts';
import {
	buildEventSegmentsWithLocations,
	deriveGridByIndex,
} from '../../services/interaction/derivers.ts';
import type { EventSegment } from '../../types';
import type { DayCellData } from '../../utils/date-grid';
import { assert, test } from 'vitest';

const createSegment = (
	id: string,
	eventOverrides: Partial<CalendarEvent>,
	segmentOverrides: Partial<EventSegment> = {},
): EventSegment => {
	const event: CalendarEvent = {
		title: id,
		allDay: false,
		date: '2026-03-01',
		startTime: '09:00',
		endTime: '10:00',
		...eventOverrides,
	};
	const start = event.date ?? '2026-03-01';
	const end = event.endDate ?? start;
	return {
		id,
		event,
		location: { file: { path: `calendar/${id}.md` }, lineNumber: undefined },
		start,
		end,
		span: 1,
		startIndex: 0,
		endIndex: 0,
		...segmentOverrides,
	};
};

const buildWeekCells = (startDay: number, count: number): DayCellData[] =>
	Array.from({ length: count }, (_, idx) => ({
		date: new Date(2026, 2, startDay + idx),
		inMonth: true,
	}));

const makeEventEntry = (path: string, event: CalendarEvent): EditableEventResponse => [
	event,
	{ file: { path }, lineNumber: undefined },
];

void test('buildListSections displays full 00:00-24:00 on intermediate day for multi-day timed event ending at 00:00', () => {
	const grid = buildWeekCells(1, 5);
	const gridByIndex = deriveGridByIndex(grid);
	const events: EditableEventResponse[] = [
		makeEventEntry('calendar/multiday-midnight.md', {
			title: 'Deploy window',
			allDay: false,
			date: '2026-03-01',
			endDate: '2026-03-03',
			startTime: '09:00',
			endTime: '00:00',
		}),
	];

	const segments = buildEventSegmentsWithLocations(events, grid);
	const sections = buildListSections(gridByIndex, segments);

	const day1 = sections.find((s) => s.key === '2026-03-01');
	const day2 = sections.find((s) => s.key === '2026-03-02');
	const day3 = sections.find((s) => s.key === '2026-03-03');

	assert.strictEqual(day1?.timed.length, 1);
	assert.strictEqual(day1?.timed[0]?.startMinutes, 9 * 60);
	assert.strictEqual(day1?.timed[0]?.endMinutes, 24 * 60);

	assert.strictEqual(day2?.timed.length, 1);
	assert.strictEqual(day2?.timed[0]?.startMinutes, 0);
	assert.strictEqual(day2?.timed[0]?.endMinutes, 24 * 60);

	assert.strictEqual(day3?.timed.length, 0);
});

void test('buildListSections handles overnight to midnight without endDate and explicit multi-day endTime', () => {
	const grid = buildWeekCells(1, 7);
	const gridByIndex = deriveGridByIndex(grid);
	const events: EditableEventResponse[] = [
		makeEventEntry('calendar/overnight.md', {
			title: 'Night shift',
			allDay: false,
			date: '2026-03-04',
			startTime: '20:00',
			endTime: '00:00',
		}),
		makeEventEntry('calendar/two-day.md', {
			title: 'Workshop',
			allDay: false,
			date: '2026-03-05',
			endDate: '2026-03-06',
			startTime: '09:00',
			endTime: '10:30',
		}),
	];

	const segments = buildEventSegmentsWithLocations(events, grid);
	const sections = buildListSections(gridByIndex, segments);

	const mar4 = sections.find((s) => s.key === '2026-03-04');
	assert.strictEqual(mar4?.timed[0]?.startMinutes, 20 * 60);
	assert.strictEqual(mar4?.timed[0]?.endMinutes, 24 * 60);

	const mar5 = sections.find((s) => s.key === '2026-03-05');
	const mar6 = sections.find((s) => s.key === '2026-03-06');
	assert.strictEqual(mar5?.timed[0]?.startMinutes, 9 * 60);
	assert.strictEqual(mar5?.timed[0]?.endMinutes, 24 * 60);
	assert.strictEqual(mar6?.timed[0]?.startMinutes, 0);
	assert.strictEqual(mar6?.timed[0]?.endMinutes, 10 * 60 + 30);
});

void test('buildListSections groups segments by day inclusion range', () => {
	const sections = buildListSections(
		[
			{ date: new Date(2026, 2, 1), key: '2026-03-01' },
			{ date: new Date(2026, 2, 2), key: '2026-03-02' },
		],
		[
			createSegment('single', { date: '2026-03-01' }),
			createSegment(
				'multi',
				{ date: '2026-03-01', endDate: '2026-03-02', allDay: true },
				{ end: '2026-03-02', span: 2 },
			),
		],
	);

	assert.strictEqual(sections[0]?.allDay.length, 1);
	assert.strictEqual(sections[0]?.timed.length, 1);
	assert.strictEqual(sections[1]?.allDay.length, 1);
	assert.strictEqual(sections[1]?.timed.length, 0);
});

void test('buildListSections sorts timed events by start time', () => {
	const sections = buildListSections(
		[{ date: new Date(2026, 2, 1), key: '2026-03-01' }],
		[
			createSegment('late', { startTime: '11:00', endTime: '12:00' }),
			createSegment('early', { startTime: '07:30', endTime: '08:00' }),
		],
	);

	const titles = sections[0]?.timed.map((entry) => entry.segment.event.title);
	assert.deepEqual(titles, ['early', 'late']);
});

void test('buildListSections slices overnight continuation on day 2 with 00:00 start and sorts before later day-2 events', () => {
	const overnight = createSegment(
		'Overnight shift',
		{
			title: 'Overnight shift',
			allDay: false,
			date: '2026-03-02',
			endDate: '2026-03-03',
			startTime: '22:00',
			endTime: '02:00',
		},
		{
			start: '2026-03-02',
			end: '2026-03-03',
			span: 2,
			startIndex: 0,
			endIndex: 1,
		},
	);
	const morningTask = createSegment(
		'Morning standup',
		{
			title: 'Morning standup',
			allDay: false,
			date: '2026-03-03',
			startTime: '09:00',
			endTime: '09:30',
		},
		{
			start: '2026-03-03',
			end: '2026-03-03',
			span: 1,
			startIndex: 1,
			endIndex: 1,
		},
	);

	const sections = buildListSections(
		[
			{ date: new Date(2026, 2, 2), key: '2026-03-02' },
			{ date: new Date(2026, 2, 3), key: '2026-03-03' },
		],
		[morningTask, overnight],
	);

	const dayTwoTimed = sections[1]?.timed ?? [];
	assert.deepEqual(
		dayTwoTimed.map((entry) => ({
			title: entry.segment.event.title,
			startMinutes: entry.startMinutes,
			endMinutes: entry.endMinutes,
		})),
		[
			{
				title: 'Overnight shift',
				startMinutes: 0,
				endMinutes: 120,
			},
			{
				title: 'Morning standup',
				startMinutes: 540,
				endMinutes: 570,
			},
		],
	);
});

void test('buildListSections falls back to date keys when segment indexes are stale', () => {
	const sections = buildListSections(
		[
			{ date: new Date(2026, 2, 1), key: '2026-03-01' },
			{ date: new Date(2026, 2, 2), key: '2026-03-02' },
		],
		[
			createSegment(
				'stale',
				{ date: '2026-03-01', endDate: '2026-03-02', allDay: true },
				{
					start: '2026-03-01',
					end: '2026-03-02',
					startIndex: 0,
					endIndex: 0,
					span: 2,
				},
			),
		],
	);

	assert.strictEqual(sections[0]?.allDay.length, 1);
	assert.strictEqual(sections[1]?.allDay.length, 1);
});

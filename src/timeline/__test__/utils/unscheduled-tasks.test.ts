import type {
	CalendarEvent,
	EditableEventResponse,
	EventLocation,
} from '../../../shared/event/types';
import { buildTimelineDayModel } from '../../services/model-service.ts';
import { assert, test } from 'vitest';

const createLocation = (path: string): EventLocation => ({
	file: { path },
	lineNumber: undefined,
});

const createEntry = (
	overrides: Partial<CalendarEvent>,
	path = 'calendar/day.md',
): EditableEventResponse => [
	{
		title: 'Task',
		allDay: false,
		date: '2026-03-02',
		endDate: '2026-03-02',
		taskEvent: true,
		...overrides,
	},
	createLocation(path),
];

void test('buildTimelineDayModel includes only unscheduled tasks active on the target day', () => {
	const entries: EditableEventResponse[] = [
		createEntry({ id: 'same-day-no-time', title: 'Same day no time' }, 'calendar/a.md'),
		createEntry(
			{
				id: 'timed',
				title: 'Timed task',
				startTime: '09:00',
				endTime: '10:00',
			},
			'calendar/b.md',
		),
		createEntry(
			{
				id: 'out-of-range',
				title: 'Next day task',
				date: '2026-03-03',
				endDate: '2026-03-03',
			},
			'calendar/c.md',
		),
		createEntry(
			{
				id: 'spanning-no-time',
				title: 'Spanning no time',
				date: '2026-03-01',
				endDate: '2026-03-03',
			},
			'calendar/d.md',
		),
		createEntry(
			{
				id: 'all-day-non-task',
				title: 'All day banner',
				allDay: true,
				taskEvent: false,
			},
			'calendar/e.md',
		),
	];

	const model = buildTimelineDayModel(entries, new Date(2026, 2, 2));
	assert.deepEqual(
		model.unscheduledTasks.map((segment) => segment.id),
		['all-day-non-task', 'same-day-no-time', 'spanning-no-time'],
	);
});

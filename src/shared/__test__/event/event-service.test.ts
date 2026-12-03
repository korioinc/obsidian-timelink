import {
	createEventModificationGuard,
	deleteEventEntry,
	saveEventEntry,
	type EventServiceCalendar,
	type EventServiceDeps,
} from '../../event/event-service.ts';
import type { EditableEventResponse } from '../../event/types.ts';
import { afterEach, assert, test, vi } from 'vitest';

const createEntry = (title: string, path: string): EditableEventResponse => [
	{
		title,
		allDay: true,
		date: '2026-04-01',
	},
	{
		file: { path },
		lineNumber: undefined,
	},
];

afterEach(() => {
	vi.restoreAllMocks();
});

void test('saveEventEntry notices uncertain state without rolling back and ignores stale superseded handles', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const initial = createEntry('Initial', 'calendar/item.md');
	let events: EditableEventResponse[] = [initial];
	const notices: string[] = [];
	const beginModification = createEventModificationGuard();

	let rejectUncertain: (error: unknown) => void = () => undefined;
	const calendar: EventServiceCalendar = {
		getEvents: () => Promise.resolve(events),
		createEvent: () => Promise.resolve(initial[1]),
		deleteEvent: () => Promise.resolve(undefined),
		modifyEvent: () =>
			new Promise((_resolve, reject) => {
				rejectUncertain = reject;
			}),
	};

	const deps: EventServiceDeps = {
		calendar,
		setEvents: (updater) => {
			events = updater(events);
		},
		scheduleReload: vi.fn(),
		notice: (message) => notices.push(message),
		updateLocation: vi.fn(),
		beginModification,
	};

	const firstSave = saveEventEntry(
		deps,
		[{ ...initial[0], title: 'Updated' }, initial[1]],
		initial,
	);
	assert.strictEqual(events[0]?.[0].title, 'Updated');

	// Uncertain error skips rollback and emits Reloading events notice.
	rejectUncertain(Object.assign(new Error('partial write'), { eventStateUncertain: true }));
	assert.strictEqual(await firstSave, false);
	assert.strictEqual(events[0]?.[0].title, 'Updated');
	assert.deepEqual(notices, ['The event may be partially saved. Reloading events.']);

	// Now verify a stale superseded handle does not roll back or notify.
	let rejectStale: (error: Error) => void = () => undefined;
	const staleDeps: EventServiceDeps = {
		...deps,
		calendar: {
			...calendar,
			modifyEvent: () =>
				new Promise((_resolve, reject) => {
					rejectStale = reject;
				}),
		},
	};
	const staleSave = saveEventEntry(
		staleDeps,
		[{ ...initial[0], title: 'StaleNext' }, initial[1]],
		initial,
	);
	// Acquire newer modification token for same path, invalidating stale handle.
	beginModification(initial[1]);
	rejectStale(new Error('network error'));
	assert.strictEqual(await staleSave, false);
	assert.strictEqual(notices.length, 1);
});

void test('deleteEventEntry removes event, returns true, and warns when linked card cleanup fails after deletion', async () => {
	const initial = createEntry('Event', 'Events/2026-04-01 Event.md');
	let events: EditableEventResponse[] = [initial];
	const notices: string[] = [];
	const calendar: EventServiceCalendar = {
		getEvents: () => Promise.resolve(events),
		createEvent: () => Promise.resolve(initial[1]),
		deleteEvent: (_location, options) => {
			options?.onLinkedCardCleanupError?.(new Error('yaml failure'));
			return Promise.resolve(initial[1]);
		},
		modifyEvent: () => Promise.resolve(),
	};

	const deps: EventServiceDeps = {
		calendar,
		setEvents: (updater) => {
			events = updater(events);
		},
		scheduleReload: vi.fn(),
		notice: (message) => notices.push(message),
		updateLocation: vi.fn(),
		beginModification: createEventModificationGuard(),
	};

	const deleted = await deleteEventEntry(deps, initial);
	assert.strictEqual(deleted, true);
	assert.deepEqual(events, []);
	assert.deepEqual(notices, ['Event deleted, but failed to clean up the linked card note.']);
});

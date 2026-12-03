import { updateEventEntry, updateEventLocation } from '../../event/event-sync.ts';
import type { EditableEventResponse } from '../../event/types.ts';
import { assert, test } from 'vitest';

const createEntry = (title: string, path: string, lineNumber?: number): EditableEventResponse => [
	{
		title,
		allDay: false,
		taskEvent: true,
		date: '2026-03-02',
	},
	{
		file: { path },
		lineNumber,
	},
];

void test('updateEventLocation matches equivalent locations even when object references differ', () => {
	const entry = createEntry('A', 'calendar/a.md');
	const events: EditableEventResponse[] = [entry];
	const previous = { file: { path: 'calendar/a.md' }, lineNumber: undefined };
	const next = { file: { path: 'calendar/b.md' }, lineNumber: undefined };
	const updated = updateEventLocation(events, previous, next);
	assert.strictEqual(updated[0]?.[1].file.path, 'calendar/b.md');
});

void test('updateEventEntry matches equivalent locations by value', () => {
	const entry = createEntry('Before', 'calendar/a.md');
	const events: EditableEventResponse[] = [entry];
	const previous = { file: { path: 'calendar/a.md' }, lineNumber: undefined };
	const next = { file: { path: 'calendar/b.md' }, lineNumber: undefined };
	const updatedEvent = { ...entry[0], title: 'After' };
	const updated = updateEventEntry(events, previous, next, updatedEvent);
	assert.strictEqual(updated[0]?.[0].title, 'After');
	assert.strictEqual(updated[0]?.[1].file.path, 'calendar/b.md');
});

void test('updateEventEntry restores original entry and location without affecting other entries', () => {
	const untouched = createEntry('Original', 'calendar/old.md');
	const movedEntry = createEntry('MovedTitle', 'calendar/new.md');
	const nextLocation = { file: { path: 'calendar/final.md' }, lineNumber: undefined };

	const updated = updateEventEntry([untouched, movedEntry], movedEntry[1], nextLocation, {
		...movedEntry[0],
		title: 'FinalTitle',
	});
	assert.strictEqual(updated[0]?.[0].title, 'Original');
	assert.strictEqual(updated[1]?.[0].title, 'FinalTitle');
	assert.strictEqual(updated[1]?.[1].file.path, 'calendar/final.md');

	const reverted = updateEventEntry(updated, nextLocation, movedEntry[1], movedEntry[0]);
	assert.strictEqual(reverted[0]?.[0].title, 'Original');
	assert.strictEqual(reverted[0]?.[1].file.path, 'calendar/old.md');
	assert.strictEqual(reverted[1]?.[0].title, 'MovedTitle');
	assert.strictEqual(reverted[1]?.[1].file.path, 'calendar/new.md');
});

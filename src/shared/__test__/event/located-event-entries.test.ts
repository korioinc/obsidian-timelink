import { buildLocatedEventEntries } from '../../event/located-event-entries.ts';
import { assert, test } from 'vitest';

void test('buildLocatedEventEntries appends stable ids while preserving existing id', () => {
	const locationA = { file: { path: 'events/a.md' }, lineNumber: undefined };
	const locationB = { file: { path: 'events/b.md' }, lineNumber: undefined };
	const entries = buildLocatedEventEntries([
		[
			{
				id: 'fixed-id',
				title: 'First',
				allDay: true,
				date: '2026-03-06',
			},
			locationA,
		],
		[
			{
				title: 'Second',
				allDay: true,
				date: '2026-03-06',
			},
			locationB,
		],
	]);

	assert.strictEqual(entries[0]?.id, 'fixed-id');
	assert.strictEqual(entries[0]?.event.id, 'fixed-id');
	assert.strictEqual(entries[1]?.id, 'events/b.md');
	assert.strictEqual(entries[1]?.event.id, 'events/b.md');
	assert.strictEqual(entries[0]?.location, locationA);
	assert.strictEqual(entries[1]?.location, locationB);
});

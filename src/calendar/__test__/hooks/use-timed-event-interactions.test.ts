import { createTimedEventSegment as createSegment } from '../../../shared/__test__/helpers/event-factories.ts';
import {
	deriveTimedDragStartState,
	deriveTimedResizeStartState,
} from '../../../shared/time-grid/timed-event-mutations.ts';
import { assert, test } from 'vitest';

void test('deriveTimedResizeStartState returns hover date and snapped minutes source', () => {
	const segment = createSegment({ endTime: '10:30', color: '#00aa00' }, { end: '2026-03-02' });
	const state = deriveTimedResizeStartState(segment);

	assert.strictEqual(state.hoverDateKey, '2026-03-02');
	assert.strictEqual(state.hoverMinutes, 10 * 60 + 30);
});

void test('deriveTimedResizeStartState uses inferred overnight end date for timed events without endDate', () => {
	const segment = createSegment(
		{
			date: '2026-06-12',
			startTime: '20:00',
			endTime: '01:01',
		},
		{ start: '2026-06-12', end: '2026-06-12' },
	);
	const state = deriveTimedResizeStartState(segment);

	assert.strictEqual(state.hoverDateKey, '2026-06-13');
	assert.strictEqual(state.hoverMinutes, 61);
});

void test('deriveTimedDragStartState returns segment start and start-time minutes', () => {
	const segment = createSegment({ startTime: '07:30', color: '#2244ff' }, { start: '2026-03-05' });
	const state = deriveTimedDragStartState(segment);

	assert.strictEqual(state.hoverDateKey, '2026-03-05');
	assert.strictEqual(state.hoverMinutes, 7 * 60 + 30);
});

void test('deriveTimedDragStartState resolves actual start from a continuation slice anchor', () => {
	const segment = createSegment(
		{
			date: '2026-03-08',
			endDate: '2026-03-09',
			startTime: '23:30',
			endTime: '02:10',
			color: '#2244ff',
		},
		{ start: '2026-03-09', end: '2026-03-09', span: 1 },
	);
	const state = deriveTimedDragStartState(segment, {
		dateKey: '2026-03-09',
		startMinutes: 0,
	});

	assert.strictEqual(state.hoverDateKey, '2026-03-08');
	assert.strictEqual(state.hoverMinutes, 23 * 60 + 30);
});

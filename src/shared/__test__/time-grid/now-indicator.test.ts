import { deriveNowIndicatorState } from '../../time-grid/timed-events-grid.ts';
import { assert, test } from 'vitest';

void test('deriveNowIndicatorState returns today index visibility and nowTop', () => {
	const dates = [new Date(2026, 2, 1), new Date(2026, 2, 2), new Date(2026, 2, 3)];
	const state = deriveNowIndicatorState({
		dates,
		isToday: (date) => date.getDate() === 2,
		now: new Date(2026, 2, 1, 9, 30),
		slotMinutes: 30,
		slotHeight: 28,
	});

	assert.strictEqual(state.todayIndex, 1);
	assert.strictEqual(state.showNowIndicator, true);
	assert.strictEqual(state.nowTop, 532);
});

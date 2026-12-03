import { formatWeekTitle } from '../../utils/month-calendar-utils.ts';
import { assert, test } from 'vitest';

void test('formatWeekTitle handles same-month, cross-month, and cross-year week spans', () => {
	assert.strictEqual(formatWeekTitle(new Date(2026, 2, 11)), '08 - 14, 03 / 2026');
	assert.strictEqual(formatWeekTitle(new Date(2026, 2, 31)), '03/29 - 04/04, 2026');
	assert.strictEqual(formatWeekTitle(new Date(2026, 11, 30)), '12/27/2026 - 01/02/2027');
});

import { cssColorToHex } from '../../event-form/event-form-color.ts';
import { getNextHourTaskTimeRange } from '../../event-form/use-event-form-draft.ts';
import { afterEach, assert, test, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
});

void test('event-form-color handles css hex/rgb normalization and 23:xx rollover safely', () => {
	assert.strictEqual(cssColorToHex('#abc'), '#AABBCC');
	assert.strictEqual(cssColorToHex('rgb(16, 32, 48)'), '#7850FF');

	vi.stubGlobal('window', {
		document: {
			createElement: () => ({
				getContext: () => ({ fillStyle: 'rgb(16, 32, 48)' }),
			}),
		},
	});
	assert.strictEqual(cssColorToHex('rgb(16, 32, 48)'), '#102030');

	assert.deepEqual(getNextHourTaskTimeRange(new Date(2026, 2, 2, 23, 20)), {
		dateOffsetDays: 1,
		startTime: '00:00',
		endTime: '01:00',
	});
	assert.deepEqual(getNextHourTaskTimeRange(new Date(2026, 2, 2, 9, 15)), {
		dateOffsetDays: 0,
		startTime: '10:00',
		endTime: '11:00',
	});
});

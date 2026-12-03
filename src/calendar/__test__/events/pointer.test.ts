import { getMonthGridDateKeyFromPoint as getDateKeyFromPoint } from '../../utils/month-calendar-utils.ts';
import { assert, test } from 'vitest';

const createGridByIndex = () => Array.from({ length: 42 }, (_, index) => ({ key: `day-${index}` }));

void test('getDateKeyFromPoint resolves date key from pointer coordinates and grid geometry', () => {
	const resolved = getDateKeyFromPoint(
		250,
		450,
		{ left: 100, top: 200, width: 700, height: 600 },
		createGridByIndex(),
	);
	assert.strictEqual(resolved, 'day-15');
});

void test('getDateKeyFromPoint returns null for zero-sized grid bounds', () => {
	assert.strictEqual(
		getDateKeyFromPoint(
			200,
			300,
			{ left: 100, top: 200, width: 0, height: 600 },
			createGridByIndex(),
		),
		null,
	);
});

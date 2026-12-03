import {
	EMPTY_TIME_SELECTION,
	getDateKeyFromPointer,
	getMinutesFromY,
	normalizeTimeSelection,
} from '../../../shared/time-grid/pointer-geometry.ts';
import { assert, test } from 'vitest';

const rect = {
	left: 100,
	top: 200,
	width: 700,
	height: 560,
} as DOMRect;

void test('getDateKeyFromPointer resolves dynamic columns and clamps boundaries', () => {
	const single = getDateKeyFromPointer(20, rect, ['2026-03-01']);
	const middle = getDateKeyFromPointer(350, rect, [
		'2026-03-01',
		'2026-03-02',
		'2026-03-03',
		'2026-03-04',
		'2026-03-05',
		'2026-03-06',
		'2026-03-07',
	]);
	const right = getDateKeyFromPointer(9999, rect, [
		'2026-03-01',
		'2026-03-02',
		'2026-03-03',
		'2026-03-04',
		'2026-03-05',
		'2026-03-06',
		'2026-03-07',
	]);
	const zeroWidth = getDateKeyFromPointer(300, { ...rect, width: 0 }, ['2026-03-01']);

	assert.strictEqual(single, '2026-03-01');
	assert.strictEqual(middle, '2026-03-03');
	assert.strictEqual(right, '2026-03-07');
	assert.strictEqual(zeroWidth, null);
});

void test('minute helpers snap and clamp pointer values', () => {
	assert.strictEqual(getMinutesFromY(275, rect.top, 28), 60);
	assert.strictEqual(getMinutesFromY(-100, rect.top, 28, 30), 0);
	assert.strictEqual(getMinutesFromY(99999, rect.top, 28, 30), 1440);
});

void test('minute helpers support custom step granularity', () => {
	assert.strictEqual(getMinutesFromY(275, rect.top, 28, 10), 20);
	const range = normalizeTimeSelection(
		{
			isSelecting: true,
			anchorDateKey: '2026-03-01',
			anchorMinutes: 10 * 60,
			hoverDateKey: '2026-03-01',
			hoverMinutes: 10 * 60 + 1,
		},
		10,
	);
	assert.ok(range);
	assert.strictEqual(range.startMinutes, 10 * 60);
	assert.strictEqual(range.endMinutes, 10 * 60 + 10);
});

void test('normalizeTimeSelection enforces minimum 30-minute range', () => {
	const range = normalizeTimeSelection({
		isSelecting: true,
		anchorDateKey: '2026-03-01',
		anchorMinutes: 10 * 60,
		hoverDateKey: '2026-03-01',
		hoverMinutes: 10 * 60 + 10,
	});

	assert.ok(range);
	assert.strictEqual(range.startDateKey, '2026-03-01');
	assert.strictEqual(range.endDateKey, '2026-03-01');
	assert.strictEqual(range.startMinutes, 10 * 60);
	assert.strictEqual(range.endMinutes, 10 * 60 + 30);
});

void test('normalizeTimeSelection clamps midnight anchor to the last valid start slot', () => {
	const range = normalizeTimeSelection({
		isSelecting: true,
		anchorDateKey: '2026-03-01',
		anchorMinutes: 24 * 60,
		hoverDateKey: '2026-03-01',
		hoverMinutes: 24 * 60,
	});

	assert.ok(range);
	assert.strictEqual(range.startDateKey, '2026-03-01');
	assert.strictEqual(range.endDateKey, '2026-03-01');
	assert.strictEqual(range.startMinutes, 23 * 60 + 30);
	assert.strictEqual(range.endMinutes, 24 * 60);
});

void test('normalizeTimeSelection normalizes backward date selection', () => {
	const range = normalizeTimeSelection({
		isSelecting: true,
		anchorDateKey: '2026-03-03',
		anchorMinutes: 10 * 60,
		hoverDateKey: '2026-03-02',
		hoverMinutes: 9 * 60,
	});

	assert.ok(range);
	assert.strictEqual(range.startDateKey, '2026-03-02');
	assert.strictEqual(range.endDateKey, '2026-03-03');
	assert.strictEqual(range.startMinutes, 9 * 60);
	assert.strictEqual(range.endMinutes, 10 * 60);
});

void test('normalizeTimeSelection normalizes backward time selection on the same date', () => {
	const range = normalizeTimeSelection({
		isSelecting: true,
		anchorDateKey: '2026-03-01',
		anchorMinutes: 10 * 60,
		hoverDateKey: '2026-03-01',
		hoverMinutes: 9 * 60,
	});

	assert.ok(range);
	assert.strictEqual(range.startDateKey, '2026-03-01');
	assert.strictEqual(range.endDateKey, '2026-03-01');
	assert.strictEqual(range.startMinutes, 9 * 60);
	assert.strictEqual(range.endMinutes, 10 * 60);
});

void test('normalizeTimeSelection preserves the end clock time across dates', () => {
	const range = normalizeTimeSelection({
		isSelecting: true,
		anchorDateKey: '2026-03-01',
		anchorMinutes: 23 * 60,
		hoverDateKey: '2026-03-02',
		hoverMinutes: 60,
	});

	assert.ok(range);
	assert.strictEqual(range.startDateKey, '2026-03-01');
	assert.strictEqual(range.endDateKey, '2026-03-02');
	assert.strictEqual(range.startMinutes, 23 * 60);
	assert.strictEqual(range.endMinutes, 60);
});

void test('normalizeTimeSelection returns null when anchor or hover is incomplete', () => {
	assert.strictEqual(
		normalizeTimeSelection({
			isSelecting: true,
			anchorDateKey: null,
			anchorMinutes: null,
			hoverDateKey: '2026-03-01',
			hoverMinutes: 600,
		}),
		null,
	);
});

void test('EMPTY_TIME_SELECTION has neutral default values', () => {
	assert.deepEqual(EMPTY_TIME_SELECTION, {
		isSelecting: false,
		anchorDateKey: null,
		anchorMinutes: null,
		hoverDateKey: null,
		hoverMinutes: null,
	});
});

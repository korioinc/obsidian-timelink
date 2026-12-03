import {
	buildBoundedRangeSegments,
	resolveGridOverlayState,
} from '../../time-grid/overlay-model.ts';
import { assert, test } from 'vitest';

void test('resolveGridOverlayState returns empty single-column selection segments when range date differs', () => {
	const { selectionSegments } = resolveGridOverlayState({
		dateKeys: ['2026-03-02'],
		selectionRange: {
			startDateKey: '2026-03-01',
			endDateKey: '2026-03-01',
			startMinutes: 120,
			endMinutes: 180,
		},
		timedDragRange: null,
	});

	assert.deepEqual(selectionSegments, []);
});

void test('resolveGridOverlayState clamps cross-day selection range end to full day in single column', () => {
	const { selectionSegments } = resolveGridOverlayState({
		dateKeys: ['2026-03-01'],
		selectionRange: {
			startDateKey: '2026-03-01',
			endDateKey: '2026-03-02',
			startMinutes: 120,
			endMinutes: 180,
		},
		timedDragRange: null,
	});

	assert.deepEqual(selectionSegments, [
		{
			columnIndex: 0,
			startMinutes: 120,
			endMinutes: 24 * 60,
		},
	]);
});

void test('buildBoundedRangeSegments expands minutes across each bounded column', () => {
	const segments = buildBoundedRangeSegments(
		{ startIndex: 2, endIndex: 4 },
		{
			startDateKey: '2026-03-01',
			endDateKey: '2026-03-03',
			startMinutes: 90,
			endMinutes: 210,
		},
	);

	assert.deepEqual(segments, [
		{ columnIndex: 2, startMinutes: 90, endMinutes: 24 * 60 },
		{ columnIndex: 3, startMinutes: 0, endMinutes: 24 * 60 },
		{ columnIndex: 4, startMinutes: 0, endMinutes: 210 },
	]);
});

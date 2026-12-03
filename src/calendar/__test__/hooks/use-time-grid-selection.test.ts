import {
	buildTimedCreateModalFromRange,
	deriveTimeSelectionStartState,
	normalizeTimeSelection,
	patchTimeSelectionHover,
	resolveTimeSelectionPointerInfo,
} from '../../../shared/time-grid/pointer-geometry.ts';
import { assert, test } from 'vitest';

void test('time selection helpers track start, hover, normalization, and create modal rollover', () => {
	const started = deriveTimeSelectionStartState('2026-03-02', 23 * 60);
	assert.strictEqual(started.isSelecting, true);
	assert.strictEqual(started.anchorDateKey, '2026-03-02');

	const hovered = patchTimeSelectionHover(started, '2026-03-02', 24 * 60);
	const normalized = normalizeTimeSelection(hovered, 30);
	assert.deepEqual(normalized, {
		startDateKey: '2026-03-02',
		endDateKey: '2026-03-02',
		startMinutes: 23 * 60,
		endMinutes: 24 * 60,
	});

	if (!normalized) {
		assert.fail('Expected normalized selection range');
	}
	const modal = buildTimedCreateModalFromRange(normalized, { taskEvent: true });
	assert.strictEqual(modal.startDate, '2026-03-02');
	assert.strictEqual(modal.endDate, '2026-03-03');
	assert.strictEqual(modal.startTime, '23:00');
	assert.strictEqual(modal.endTime, '00:00');
	assert.strictEqual(modal.taskEvent, true);
});

void test('resolveTimeSelectionPointerInfo extracts snapped dateKey and minutes from target geometry', () => {
	const target = {
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			width: 700,
			height: 1344,
		}),
	} as unknown as HTMLDivElement;
	const info = resolveTimeSelectionPointerInfo({
		event: {
			currentTarget: target,
			clientX: 150,
			clientY: 28 * 4,
		} as unknown as PointerEvent,
		dateKeys: [
			'2026-03-01',
			'2026-03-02',
			'2026-03-03',
			'2026-03-04',
			'2026-03-05',
			'2026-03-06',
			'2026-03-07',
		],
		slotHeight: 28,
		stepMinutes: 30,
	});

	assert.strictEqual(info?.target, target);
	assert.strictEqual(info?.dateKey, '2026-03-02');
	assert.strictEqual(info?.minutes, 120);
});

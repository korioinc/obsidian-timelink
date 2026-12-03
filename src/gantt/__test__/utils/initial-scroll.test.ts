import { resolveInitialGanttScrollLeft } from '../../services/year-grid-layout.ts';
import { assert, test } from 'vitest';

void test('resolveInitialGanttScrollLeft positions today near the left-center of the visible track', () => {
	const scrollLeft = resolveInitialGanttScrollLeft({
		todayDayIndex: 33,
		dayColumnWidth: 20,
		labelColumnWidth: 360,
		viewportWidth: 1200,
		totalDays: 365,
	});

	assert.strictEqual(scrollLeft, 366);
});

void test('resolveInitialGanttScrollLeft clamps to zero near the start of the year', () => {
	const scrollLeft = resolveInitialGanttScrollLeft({
		todayDayIndex: 1,
		dayColumnWidth: 20,
		labelColumnWidth: 360,
		viewportWidth: 1200,
		totalDays: 365,
	});

	assert.strictEqual(scrollLeft, 0);
});

void test('resolveInitialGanttScrollLeft returns zero when today index or width is unavailable', () => {
	const scrollLeft = resolveInitialGanttScrollLeft({
		todayDayIndex: null,
		dayColumnWidth: 20,
		labelColumnWidth: 360,
		viewportWidth: 1200,
		totalDays: 365,
	});

	assert.strictEqual(scrollLeft, 0);
	assert.strictEqual(
		resolveInitialGanttScrollLeft({
			todayDayIndex: 100,
			dayColumnWidth: 20,
			labelColumnWidth: 360,
			viewportWidth: 0,
			totalDays: 365,
		}),
		0,
	);
});

void test('resolveInitialGanttScrollLeft clamps to the end of the track for late-year dates and narrow panes', () => {
	const scrollLeft = resolveInitialGanttScrollLeft({
		todayDayIndex: 360,
		dayColumnWidth: 20,
		labelColumnWidth: 360,
		viewportWidth: 1200,
		totalDays: 365,
	});

	assert.strictEqual(scrollLeft, 6460);

	const narrowPaneScrollLeft = resolveInitialGanttScrollLeft({
		todayDayIndex: 120,
		dayColumnWidth: 20,
		labelColumnWidth: 360,
		viewportWidth: 300,
		totalDays: 365,
	});
	assert.isAbove(narrowPaneScrollLeft, 0);
});

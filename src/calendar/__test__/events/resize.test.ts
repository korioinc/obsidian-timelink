import {
	createResizeEffectHandlers,
	handleResizeStartFactory,
} from '../../services/interaction/resize.ts';
import type { CalendarEvent, EventSegment } from '../../types';
import { afterEach, assert, test, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
});

const stubWindowTimers = (): void => {
	vi.stubGlobal('window', {
		setTimeout(callback: () => void): number {
			callback();
			return 0;
		},
	});
};

const createSegment = (
	eventOverrides: Partial<CalendarEvent> = {},
	segmentOverrides: Partial<EventSegment> = {},
): EventSegment => {
	const baseEvent: CalendarEvent = {
		title: 'Sample event',
		allDay: true,
		date: '2026-03-03',
	};
	const event = { ...baseEvent, ...eventOverrides };
	const start = event.date ?? '2026-03-03';
	const end = event.endDate ?? start;
	return {
		id: 'segment-1',
		event,
		location: {
			file: { path: 'calendar/sample.md' },
			lineNumber: undefined,
		},
		start,
		end,
		span: 1,
		startIndex: 0,
		endIndex: 0,
		...segmentOverrides,
	};
};

void test('createResizeEffectHandlers returns null when no active resizing exists', () => {
	assert.strictEqual(
		createResizeEffectHandlers(
			null,
			() => null,
			() => null,
			() => undefined,
			() => undefined,
			() => undefined,
			{ current: false },
		),
		null,
	);
});

void test('handleResizeStartFactory stores target segment and initial actualEnd hover date', () => {
	let active: EventSegment | null = null;
	let hover: string | null = null;
	const startResize = handleResizeStartFactory(
		(segment) => {
			active = segment;
		},
		(dateKey) => {
			hover = dateKey;
		},
	);
	const segment = createSegment(
		{ endDate: '2026-03-05' },
		{ end: '2026-03-04', actualEnd: '2026-03-05' },
	);

	startResize(segment);

	assert.strictEqual(active, segment);
	assert.strictEqual(hover, '2026-03-05');
});

void test('createResizeEffectHandlers updates hover on pointer move, skips no-op save, and clamps end date', () => {
	stubWindowTimers();
	const segment = createSegment({ date: '2026-03-03' });
	let currentResizing: EventSegment | null = segment;
	let hover: string | null = '2026-03-03';
	const saved: Array<{ date?: string; endDate?: string | null }> = [];
	const isResizingRef = { current: true };

	const handlers = createResizeEffectHandlers(
		segment,
		() => hover,
		(clientX) => (clientX > 200 ? '2026-03-06' : '2026-03-01'),
		(next) => {
			hover = next;
		},
		(next) => {
			saved.push({ date: next[0].date, endDate: next[0].endDate });
		},
		(next) => {
			currentResizing = next;
		},
		isResizingRef,
	);

	assert.isNotNull(handlers);
	handlers?.handlePointerMove({ clientX: 250, clientY: 100 } as PointerEvent);
	assert.strictEqual(hover, '2026-03-06');

	handlers?.handlePointerUp();
	assert.deepEqual(saved, [{ date: '2026-03-03', endDate: '2026-03-06' }]);
	assert.strictEqual(currentResizing, null);
	assert.strictEqual(isResizingRef.current, false);

	// Shrinking before start date clamps to start date and skips save if unchanged.
	const unchangedHandlers = createResizeEffectHandlers(
		createSegment({ date: '2026-03-03' }),
		() => '2026-03-01',
		() => '2026-03-01',
		() => undefined,
		() => {
			throw new Error('Must not save unchanged event');
		},
		() => undefined,
		{ current: true },
	);
	unchangedHandlers?.handlePointerUp();
});

void test('createResizeEffectHandlers handleCancel clears state without saving and timed 00:00 guard extends 24h events cleanly', () => {
	stubWindowTimers();
	const cancelRef = { current: true };
	let active: EventSegment | null = createSegment({ date: '2026-03-03' });
	let hover: string | null = '2026-03-07';

	const cancelHandlers = createResizeEffectHandlers(
		active,
		() => hover,
		() => null,
		(next) => {
			hover = next;
		},
		() => {
			throw new Error('Must not save on cancel');
		},
		(next) => {
			active = next;
		},
		cancelRef,
	);
	cancelHandlers?.handleCancel();
	assert.strictEqual(active, null);
	assert.strictEqual(hover, null);
	assert.strictEqual(cancelRef.current, false);

	// Exclusive 00:00 end boundary prevents collapsing a 24h timed event onto same day.
	let savedEndDate: string | null | undefined;
	const midnightSegment = createSegment({
		allDay: false,
		date: '2026-03-03',
		endDate: '2026-03-05',
		startTime: '00:00',
		endTime: '00:00',
	});
	const midnightHandlers = createResizeEffectHandlers(
		midnightSegment,
		() => '2026-03-03',
		() => null,
		() => undefined,
		(next) => {
			savedEndDate = next[0].endDate;
		},
		() => undefined,
		{ current: true },
	);
	midnightHandlers?.handlePointerUp();
	assert.strictEqual(savedEndDate, '2026-03-04');
});

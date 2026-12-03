import { resolveNormalizedEventDateRange } from '../../shared/event/date-range';
import { diffInDays, formatDateKey, parseDateKey, toMinutes } from '../../shared/event/model-utils';
import type { CalendarEvent, EventSegment } from '../types';
import type { DayCellData } from './date-grid';
import { compareEventTimeMinutesThenTitle } from './event-order';

type LayoutEventSegment = Omit<EventSegment, 'id' | 'location'>;

const indexByDate = (grid: DayCellData[]): Map<string, number> => {
	const map = new Map<string, number>();
	grid.forEach((cell, index) => {
		map.set(formatDateKey(cell.date), index);
	});
	return map;
};

export const buildEventSegments = (
	events: CalendarEvent[],
	grid: DayCellData[],
): LayoutEventSegment[] => {
	const dateToIndex = indexByDate(grid);
	const firstCell = grid[0];
	const lastCell = grid[grid.length - 1];
	if (!firstCell || !lastCell) {
		return [];
	}
	const gridStartDate = parseDateKey(formatDateKey(firstCell.date));
	const gridEndDate = parseDateKey(formatDateKey(lastCell.date));
	const segments: LayoutEventSegment[] = [];

	for (const event of events) {
		const range = resolveNormalizedEventDateRange(event);
		if (!range) continue;

		const startDate = parseDateKey(range.startKey);
		const endDate = parseDateKey(range.endKey);
		if (endDate < gridStartDate || startDate > gridEndDate) {
			continue;
		}
		const clampedStartDate = startDate < gridStartDate ? gridStartDate : startDate;
		const clampedEndDate = endDate > gridEndDate ? gridEndDate : endDate;
		const clampedStart = formatDateKey(clampedStartDate);
		const clampedEnd = formatDateKey(clampedEndDate);
		const startIndex = dateToIndex.get(clampedStart) ?? -1;
		const endIndex = dateToIndex.get(clampedEnd) ?? -1;
		if (startIndex === -1 || endIndex === -1) {
			continue;
		}
		segments.push({
			event,
			start: clampedStart,
			end: clampedEnd,
			actualStart: range.startKey,
			actualEnd: range.endKey,
			span: diffInDays(clampedStartDate, clampedEndDate) + 1,
			startIndex,
			endIndex,
		});
	}

	segments.sort((a, b) => {
		if (a.startIndex !== b.startIndex) {
			return a.startIndex - b.startIndex;
		}
		if (a.span !== b.span) {
			return b.span - a.span;
		}
		return compareEventTimeMinutesThenTitle(
			toMinutes(a.event.startTime),
			toMinutes(b.event.startTime),
			a.event.title,
			b.event.title,
		);
	});

	return segments;
};

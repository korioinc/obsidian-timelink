import {
	addDays,
	compareDateKey,
	formatDateKey,
	isValidDateKey,
	parseDateKey,
	resolveEffectiveTimedEventRange,
	toMinutes,
} from './model-utils';
import type { CalendarEvent } from './types';

type DateRange = {
	startKey: string;
	endKey: string;
};

export const resolveNormalizedEventDateRange = (
	event: Pick<CalendarEvent, 'allDay' | 'date' | 'endDate' | 'startTime' | 'endTime'>,
): DateRange | null => {
	if (!isValidDateKey(event.date)) return null;
	const startKey = event.date;
	const timedRange = resolveEffectiveTimedEventRange(event);
	const fallbackEndKey = isValidDateKey(event.endDate) ? event.endDate : startKey;
	let endKey = timedRange?.endKey ?? fallbackEndKey;
	const endMinutes = toMinutes(event.endTime, { allow24: true });
	// Treat next-day 00:00 as an exclusive boundary for timed events.
	if (!event.allDay && endMinutes === 0 && endKey !== startKey) {
		endKey = formatDateKey(addDays(parseDateKey(endKey), -1));
	}
	if (compareDateKey(endKey, startKey) < 0) {
		endKey = startKey;
	}
	return { startKey, endKey };
};

export const isDateKeyInRange = (dateKey: string, range: DateRange): boolean => {
	return compareDateKey(dateKey, range.startKey) >= 0 && compareDateKey(dateKey, range.endKey) <= 0;
};

import { normalizeHexColor } from '../utils/normalize-hex-color';
import {
	addDays,
	compareDateKey,
	diffInDays,
	formatDateKey,
	isValidDateKey,
	MINUTES_IN_DAY,
	parseDateKey,
	resolveEffectiveTimedEventRange,
	toMinutes,
} from './model-utils';
import type { CalendarEvent, EventModalState, EventSegment } from './types';

export type EventDraft = {
	title: string;
	date: string;
	endDate?: string;
	allDay: boolean;
	taskEvent: boolean;
	isCompleted: boolean;
	startTime: string;
	endTime: string;
	color: string;
};

const normalizeEventEndDate = (startDate: string, endDate?: string | null): string | undefined => {
	if (!endDate || !isValidDateKey(endDate)) return undefined;
	const normalized = compareDateKey(endDate, startDate) < 0 ? startDate : endDate;
	return normalized === startDate ? undefined : normalized;
};

/** Returns true when `endDate` is `startDate + 1 day` solely due to an overnight wrap (`end <= start`). */
const isOvernightRollover = (
	startDate: string,
	endDate: string | undefined,
	startTime?: string | null,
	endTime?: string | null,
): boolean => {
	if (!endDate || !isValidDateKey(startDate)) return false;
	const nextDayKey = formatDateKey(addDays(parseDateKey(startDate), 1));
	if (endDate !== nextDayKey) return false;
	const startMinutes = toMinutes(startTime);
	const endMinutes = toMinutes(endTime, { allow24: true });
	return startMinutes !== null && endMinutes !== null && endMinutes <= startMinutes;
};

const normalizeDraftEndDate = (
	draft: Pick<EventDraft, 'allDay' | 'date' | 'startTime' | 'endTime'>,
	endDate?: string | null,
	previousOvernightSource?: {
		date: string;
		endDate?: string | null;
		allDay: boolean;
		startTime?: string | null;
		endTime?: string | null;
	},
): string | undefined => {
	let normalizedEndDate = normalizeEventEndDate(draft.date, endDate);
	if (draft.allDay) return normalizedEndDate;

	if (
		normalizedEndDate &&
		previousOvernightSource &&
		!previousOvernightSource.allDay &&
		isOvernightRollover(
			previousOvernightSource.date,
			previousOvernightSource.endDate ?? undefined,
			previousOvernightSource.startTime,
			previousOvernightSource.endTime,
		)
	) {
		const nextStart = toMinutes(draft.startTime);
		const nextEnd = toMinutes(draft.endTime, { allow24: true });
		if (nextStart !== null && nextEnd !== null && nextEnd > nextStart) {
			normalizedEndDate = undefined;
		}
	}

	const range = resolveEffectiveTimedEventRange({
		allDay: draft.allDay,
		date: draft.date,
		endDate: normalizedEndDate,
		startTime: draft.startTime,
		endTime: draft.endTime,
	});
	return range && range.endKey !== range.startKey ? range.endKey : undefined;
};

export const validateEventDraft = (draft: EventDraft, effectiveEndDate?: string): string | null => {
	if (!draft.title.trim()) {
		return 'Please enter a title.';
	}
	if (!isValidDateKey(draft.date)) {
		return 'Please enter a valid date.';
	}
	if (!draft.allDay) {
		const hasStart = draft.startTime.trim().length > 0;
		const hasEnd = draft.endTime.trim().length > 0;
		if (!hasStart || !hasEnd) {
			return 'Start and end times are required for timed events.';
		}
		const startMinutes = toMinutes(draft.startTime);
		const endMinutes = toMinutes(draft.endTime, { allow24: true });
		if (startMinutes === null || endMinutes === null) {
			return 'Please enter valid start and end times.';
		}
		const sameDay = !effectiveEndDate || compareDateKey(effectiveEndDate, draft.date) <= 0;
		if (sameDay && startMinutes === endMinutes) {
			return 'End time must differ from start time.';
		}
	}
	return null;
};

const applyDraftTimeFields = (event: CalendarEvent, draft: EventDraft): CalendarEvent => {
	if (draft.allDay) {
		delete event.startTime;
		delete event.endTime;
		return event;
	}
	event.startTime = draft.startTime;
	event.endTime = draft.endTime;
	return event;
};

const normalizeLegacyTimedEventBoundary = (event: CalendarEvent): CalendarEvent => {
	if (event.allDay) return event;
	const dateKey = event.date;
	if (!isValidDateKey(dateKey)) return event;
	const endMinutes = toMinutes(event.endTime, { allow24: true });
	if (endMinutes !== MINUTES_IN_DAY) return event;
	const baseEndDate = event.endDate ?? dateKey;
	const normalizedEndDate = formatDateKey(addDays(parseDateKey(baseEndDate), 1));
	return {
		...event,
		endDate: normalizedEndDate,
		endTime: '00:00',
	};
};

export const buildEventModalState = (segment: EventSegment): EventModalState => {
	const normalizedEvent = normalizeLegacyTimedEventBoundary(segment.event);
	const normalizedSegment =
		normalizedEvent === segment.event ? segment : { ...segment, event: normalizedEvent };
	return {
		segment: normalizedSegment,
		date: normalizedEvent.date ?? segment.start,
		title: normalizedEvent.title,
		allDay: normalizedEvent.allDay,
		taskEvent: normalizedEvent.taskEvent ?? false,
		isCompleted: Boolean(normalizedEvent.completed),
		startTime: normalizedEvent.startTime ?? '',
		endTime: normalizedEvent.endTime ?? '',
		color: normalizedEvent.color ?? '',
	};
};

export const buildEditedEventFromDraft = (
	modal: EventModalState,
	draft: EventDraft,
	normalizedEndDate: string | undefined,
): CalendarEvent => {
	const completed = draft.taskEvent ? draft.isCompleted : false;
	const normalizedColor = normalizeHexColor(draft.color);
	const nextEvent: CalendarEvent = {
		...modal.segment.event,
		title: draft.title,
		allDay: draft.allDay,
		date: draft.date,
		endDate: normalizedEndDate,
		startDate: modal.segment.event.startDate,
		taskEvent: draft.taskEvent,
		completed,
		color: normalizedColor ?? undefined,
	};
	return applyDraftTimeFields(nextEvent, draft);
};

export const buildCreatedEventFromDraft = (
	draft: EventDraft,
	normalizedEndDate: string | undefined,
): CalendarEvent => {
	const normalizedColor = normalizeHexColor(draft.color);
	const nextEvent: CalendarEvent = {
		title: draft.title,
		allDay: draft.allDay,
		date: draft.date,
		taskEvent: draft.taskEvent,
		...(normalizedEndDate ? { endDate: normalizedEndDate } : {}),
		...(draft.taskEvent ? { completed: draft.isCompleted } : {}),
		...(normalizedColor ? { color: normalizedColor } : {}),
	};
	return applyDraftTimeFields(nextEvent, draft);
};

export const updateEventFormDraft = (
	prev: EventDraft,
	patch: Partial<EventDraft>,
	originalSource: Pick<EventDraft, 'date' | 'endDate' | 'allDay' | 'startTime' | 'endTime'>,
): EventDraft => {
	const next: EventDraft = { ...prev, ...patch };

	// Keep the existing multi-day/overnight span anchored to start date changes.
	if (
		patch.date !== undefined &&
		patch.date !== prev.date &&
		!('endDate' in patch) &&
		isValidDateKey(prev.date) &&
		isValidDateKey(patch.date) &&
		isValidDateKey(prev.endDate)
	) {
		const offsetDays = diffInDays(parseDateKey(prev.date), parseDateKey(patch.date));
		if (offsetDays !== 0) {
			next.endDate = formatDateKey(addDays(parseDateKey(prev.endDate), offsetDays));
		}
	}

	if (
		patch.allDay === true &&
		!prev.allDay &&
		!('endDate' in patch) &&
		isOvernightRollover(prev.date, prev.endDate, prev.startTime, prev.endTime)
	) {
		next.endDate = undefined;
	}

	if (
		(patch.startTime !== undefined || patch.endTime !== undefined) &&
		!('endDate' in patch) &&
		!next.allDay &&
		next.endDate &&
		isValidDateKey(next.date)
	) {
		const nextDayKey = formatDateKey(addDays(parseDateKey(next.date), 1));
		const wasOvernight =
			(!prev.allDay &&
				isOvernightRollover(prev.date, prev.endDate, prev.startTime, prev.endTime)) ||
			(!originalSource.allDay &&
				isOvernightRollover(
					originalSource.date,
					originalSource.endDate,
					originalSource.startTime,
					originalSource.endTime,
				));
		const nextStart = toMinutes(next.startTime);
		const nextEnd = toMinutes(next.endTime, { allow24: true });
		if (
			next.endDate === nextDayKey &&
			wasOvernight &&
			nextStart !== null &&
			nextEnd !== null &&
			nextEnd > nextStart
		) {
			next.endDate = undefined;
		}
	}

	return next;
};

export const resolveDraftEndDate = (
	draft: EventDraft,
	fallback: {
		date: string;
		endDate?: string | null;
		allDay: boolean;
		startTime?: string | null;
		endTime?: string | null;
	},
): string | undefined => {
	const hasExplicitEndDate = 'endDate' in draft;
	const baseEndDate = hasExplicitEndDate ? draft.endDate : fallback.endDate;
	const shouldCheckPreviousOvernight = !hasExplicitEndDate || baseEndDate === fallback.endDate;
	return normalizeDraftEndDate(
		draft,
		baseEndDate,
		shouldCheckPreviousOvernight ? fallback : undefined,
	);
};

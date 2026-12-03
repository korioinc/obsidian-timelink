import {
	addDays,
	clampMinutes,
	compareDateKey,
	diffInDays,
	formatDateKey,
	formatTime,
	MINUTES_IN_DAY,
	parseDateKey,
	resolveEffectiveTimedEventRange,
	toMinutes,
} from '../event/model-utils';
import type {
	CalendarEvent,
	EditableEventResponse,
	EventSegment,
	TimeSelectionRange,
	TimedDragAnchor,
} from '../event/types';
import { normalizeBoundaryDateAndMinutes } from './pointer-geometry';

const DEFAULT_STEP_MINUTES = 30;

const normalizeEndDate = (startKey: string, endKey: string) =>
	compareDateKey(endKey, startKey) < 0 ? startKey : endKey;

const resolveTimedEventStartBoundary = (segment: EventSegment) => ({
	dateKey: segment.event.date ?? segment.start,
	minutes: toMinutes(segment.event.startTime) ?? 0,
});

const resolveTimedInteractionRange = (segment: EventSegment) => {
	const effectiveRange = resolveEffectiveTimedEventRange(segment.event);
	if (effectiveRange) {
		return effectiveRange;
	}
	const startKey = segment.event.date ?? segment.start;
	const endKey = normalizeEndDate(startKey, segment.event.endDate ?? segment.end);
	return {
		startKey,
		endKey,
		startMinutes: toMinutes(segment.event.startTime) ?? 0,
		endMinutes: toMinutes(segment.event.endTime, { allow24: true }) ?? 0,
	};
};

const getTimedDragAnchorOffsetMinutes = (
	segment: EventSegment,
	dragAnchor: TimedDragAnchor,
): number => {
	const actualStart = resolveTimedEventStartBoundary(segment);
	return (
		diffInDays(parseDateKey(actualStart.dateKey), parseDateKey(dragAnchor.dateKey)) *
			MINUTES_IN_DAY +
		(dragAnchor.startMinutes - actualStart.minutes)
	);
};

const getShiftedTimedRange = ({
	baseStartKey,
	baseEndKey,
	hoverKey,
	baseStartMinutes,
	baseEndMinutes,
	hoverMinutes,
}: {
	baseStartKey: string;
	baseEndKey: string;
	hoverKey: string;
	baseStartMinutes: number;
	baseEndMinutes: number;
	hoverMinutes: number;
}) => {
	const baseSpanDays = diffInDays(parseDateKey(baseStartKey), parseDateKey(baseEndKey));
	const durationMinutes = Math.max(
		0,
		baseSpanDays * MINUTES_IN_DAY + (baseEndMinutes - baseStartMinutes),
	);
	const startMinutes = clampMinutes(hoverMinutes);
	const totalEndMinutes = startMinutes + durationMinutes;
	const endDayOffset = Math.floor(totalEndMinutes / MINUTES_IN_DAY);
	const endMinutes = totalEndMinutes - endDayOffset * MINUTES_IN_DAY;
	const endDateKey = formatDateKey(addDays(parseDateKey(hoverKey), endDayOffset));
	return {
		startMinutes,
		endMinutes,
		endDateKey,
	};
};

const resolveTimedResizeEndBoundary = ({
	startKey,
	startMinutes,
	endKey,
	endMinutes,
	minimumDurationMinutes,
}: {
	startKey: string;
	startMinutes: number;
	endKey: string;
	endMinutes: number;
	minimumDurationMinutes: number;
}) => {
	const minimumDuration = Math.max(1, minimumDurationMinutes);
	const normalizedEndMinutes =
		endKey === startKey && endMinutes <= startMinutes ? startMinutes + minimumDuration : endMinutes;
	return normalizeBoundaryDateAndMinutes(endKey, normalizedEndMinutes);
};

const computeTimedResizeRange = (
	timedResizing: EventSegment,
	timedResizeHoverDateKey: string | null,
	timedResizeHoverMinutes: number | null,
	minimumDurationMinutes = DEFAULT_STEP_MINUTES,
): TimeSelectionRange => {
	const range = resolveTimedInteractionRange(timedResizing);
	const startKey = range.startKey;
	const endKey = timedResizeHoverDateKey
		? normalizeEndDate(startKey, timedResizeHoverDateKey)
		: range.endKey;
	const startMinutes = range.startMinutes;
	const endMinutes = timedResizeHoverMinutes ?? range.endMinutes;
	const normalizedEnd = resolveTimedResizeEndBoundary({
		startKey,
		startMinutes,
		endKey,
		endMinutes,
		minimumDurationMinutes,
	});
	return {
		startDateKey: startKey,
		endDateKey: normalizedEnd.dateKey,
		startMinutes,
		endMinutes: normalizedEnd.minutes,
	};
};

export const deriveTimedResizeRange = (
	timedResizing: EventSegment | null,
	timedResizeHoverDateKey: string | null,
	timedResizeHoverMinutes: number | null,
	minimumDurationMinutes = DEFAULT_STEP_MINUTES,
): TimeSelectionRange | null => {
	if (!timedResizing) return null;
	return computeTimedResizeRange(
		timedResizing,
		timedResizeHoverDateKey,
		timedResizeHoverMinutes,
		minimumDurationMinutes,
	);
};

export const buildTimedResizeEvent = (
	timedResizing: EventSegment,
	timedResizeHoverDateKey: string | null,
	timedResizeHoverMinutes: number | null,
	minimumDurationMinutes = DEFAULT_STEP_MINUTES,
): CalendarEvent => {
	const nextRange = computeTimedResizeRange(
		timedResizing,
		timedResizeHoverDateKey,
		timedResizeHoverMinutes,
		minimumDurationMinutes,
	);
	return {
		...timedResizing.event,
		endDate: nextRange.endDateKey === nextRange.startDateKey ? undefined : nextRange.endDateKey,
		endTime: formatTime(nextRange.endMinutes),
		startTime: timedResizing.event.startTime ?? formatTime(nextRange.startMinutes),
	};
};

type ResizeCommitEntries = {
	next: EditableEventResponse;
	previous: EditableEventResponse;
};

export const buildDefaultResizeCommitEntries = (
	segment: EventSegment,
	hoverDateKey: string | null,
	hoverMinutes: number | null,
	minimumDurationMinutes?: number,
): ResizeCommitEntries => {
	const nextEvent = buildTimedResizeEvent(
		segment,
		hoverDateKey,
		hoverMinutes,
		minimumDurationMinutes,
	);
	return {
		next: [nextEvent, segment.location],
		previous: [segment.event, segment.location],
	};
};

export const deriveTimedDragRange = (
	timedDragging: EventSegment | null,
	timedDragHoverDateKey: string | null,
	timedDragHoverMinutes: number | null,
): TimeSelectionRange | null => {
	if (!timedDragging) return null;
	const range = resolveTimedInteractionRange(timedDragging);
	const baseStartKey = range.startKey;
	const baseEndKey = range.endKey;
	const baseStartMinutes = range.startMinutes;
	const baseEndMinutes = range.endMinutes;
	const hoverKey = timedDragHoverDateKey ?? baseStartKey;
	const hoverMinutes = timedDragHoverMinutes ?? baseStartMinutes;
	const { startMinutes, endMinutes, endDateKey } = getShiftedTimedRange({
		baseStartKey,
		baseEndKey,
		hoverKey,
		baseStartMinutes,
		baseEndMinutes,
		hoverMinutes,
	});
	return {
		startDateKey: hoverKey,
		endDateKey,
		startMinutes,
		endMinutes,
	};
};

export const resolveTimedDragHoverState = (
	timedDragging: EventSegment,
	hoverDateKey: string,
	hoverMinutes: number,
	dragAnchor?: TimedDragAnchor | null,
) => {
	if (!dragAnchor) {
		return {
			dateKey: hoverDateKey,
			minutes: hoverMinutes,
		};
	}

	const anchorOffsetMinutes = getTimedDragAnchorOffsetMinutes(timedDragging, dragAnchor);
	return normalizeBoundaryDateAndMinutes(hoverDateKey, hoverMinutes - anchorOffsetMinutes);
};

export const buildTimedDragDropEvent = (
	timedDragging: EventSegment,
	hoverKey: string,
	hoverMinutes: number,
): CalendarEvent => {
	const range = resolveTimedInteractionRange(timedDragging);
	const { startMinutes, endMinutes, endDateKey } = getShiftedTimedRange({
		baseStartKey: range.startKey,
		baseEndKey: range.endKey,
		hoverKey,
		baseStartMinutes: range.startMinutes,
		baseEndMinutes: range.endMinutes,
		hoverMinutes,
	});
	const normalizedStart = normalizeBoundaryDateAndMinutes(hoverKey, startMinutes);
	const normalizedEnd = normalizeBoundaryDateAndMinutes(endDateKey, endMinutes);
	return {
		...timedDragging.event,
		allDay: false,
		date: normalizedStart.dateKey,
		endDate: normalizedEnd.dateKey === normalizedStart.dateKey ? undefined : normalizedEnd.dateKey,
		startTime: formatTime(normalizedStart.minutes),
		endTime: formatTime(normalizedEnd.minutes),
	};
};

export const hasTimedEventScheduleChanged = (
	next: Pick<CalendarEvent, 'allDay' | 'date' | 'endDate' | 'startTime' | 'endTime'>,
	previous: Pick<CalendarEvent, 'allDay' | 'date' | 'endDate' | 'startTime' | 'endTime'>,
): boolean => {
	const normalizeEndDateValue = (event: { date?: string; endDate?: string | null }) => {
		const date = event.date ?? undefined;
		const endDate = event.endDate ?? undefined;
		return endDate === date ? undefined : endDate;
	};
	return (
		next.allDay !== previous.allDay ||
		next.date !== previous.date ||
		next.startTime !== previous.startTime ||
		next.endTime !== previous.endTime ||
		normalizeEndDateValue(next) !== normalizeEndDateValue(previous)
	);
};

export const deriveTimedResizeStartState = (segment: EventSegment) => {
	const range = resolveEffectiveTimedEventRange(segment.event);
	return {
		hoverDateKey: range && range.endKey !== range.startKey ? range.endKey : segment.end,
		hoverMinutes: range?.endMinutes ?? toMinutes(segment.event.endTime, { allow24: true }) ?? null,
	};
};

export const deriveTimedDragStartState = (
	segment: EventSegment,
	dragAnchor?: TimedDragAnchor | null,
) => {
	const baseState = dragAnchor
		? resolveTimedDragHoverState(segment, dragAnchor.dateKey, dragAnchor.startMinutes, dragAnchor)
		: {
				dateKey: segment.start,
				minutes: toMinutes(segment.event.startTime) ?? 0,
			};
	return {
		hoverDateKey: baseState.dateKey,
		hoverMinutes: baseState.minutes,
	};
};

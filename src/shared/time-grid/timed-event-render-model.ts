import { canMoveEvent } from '../event/event-sync';
import {
	addDays,
	clampMinutes,
	compareDateKey,
	DEFAULT_EVENT_COLOR,
	formatDateKey,
	formatTime,
	MINUTES_IN_DAY,
	normalizeEventColor,
	parseDateKey,
	toMinutes,
} from '../event/model-utils';
import type { TimeSelectionRange, TimedDragAnchor, TimedEventPlacement } from '../event/types';
import { normalizeDateRangeKeys, type DateRangeKeys } from './overlay-model';

const deriveResizeVisualRange = (
	cellDateKey: string,
	eventStartMinutes: number,
	timedResizeRange: TimeSelectionRange,
	resizeRangeKeys: DateRangeKeys,
) => {
	if (resizeRangeKeys.startKey === resizeRangeKeys.endKey) {
		return {
			startMinutes: eventStartMinutes,
			endMinutes: timedResizeRange.endMinutes,
		};
	}
	if (cellDateKey === resizeRangeKeys.startKey) {
		return {
			startMinutes: eventStartMinutes,
			endMinutes: MINUTES_IN_DAY,
		};
	}
	if (cellDateKey === resizeRangeKeys.endKey) {
		return {
			startMinutes: 0,
			endMinutes: timedResizeRange.endMinutes,
		};
	}
	return {
		startMinutes: 0,
		endMinutes: MINUTES_IN_DAY,
	};
};

export const deriveTimedEventVisualState = ({
	cellDateKey,
	eventStartMinutes,
	eventEndMinutes,
	placementStartMinutes,
	placementEndMinutes,
	slotMinutes,
	slotHeight,
	isResizingEvent,
	timedDragStartMinutes,
	timedDragEndMinutes,
	timedResizeRange,
	resizeRangeKeys,
}: {
	cellDateKey: string;
	eventStartMinutes: number;
	eventEndMinutes: number;
	placementStartMinutes: number;
	placementEndMinutes: number;
	slotMinutes: number;
	slotHeight: number;
	isResizingEvent: boolean;
	timedDragStartMinutes: number | null;
	timedDragEndMinutes: number | null;
	timedResizeRange: TimeSelectionRange | null;
	resizeRangeKeys: DateRangeKeys | null;
}) => {
	const isResizingMidnightEnd =
		isResizingEvent &&
		timedResizeRange !== null &&
		resizeRangeKeys !== null &&
		timedResizeRange.endMinutes === 0 &&
		resizeRangeKeys.endKey === formatDateKey(addDays(parseDateKey(cellDateKey), 1));
	const labelStartMinutes = timedDragStartMinutes ?? eventStartMinutes;
	const labelEndMinutes =
		timedDragEndMinutes ??
		(isResizingEvent &&
		timedResizeRange &&
		(resizeRangeKeys?.endKey === cellDateKey || isResizingMidnightEnd)
			? timedResizeRange.endMinutes
			: eventEndMinutes);

	let visualStartMinutes: number | null = null;
	let visualEndMinutes: number | null = null;

	if (isResizingEvent && timedResizeRange && resizeRangeKeys) {
		const range = deriveResizeVisualRange(
			cellDateKey,
			eventStartMinutes,
			timedResizeRange,
			resizeRangeKeys,
		);
		visualStartMinutes = range.startMinutes;
		visualEndMinutes = range.endMinutes;
	} else if (timedDragStartMinutes !== null && timedDragEndMinutes !== null) {
		visualStartMinutes = timedDragStartMinutes;
		visualEndMinutes = timedDragEndMinutes;
	}

	if (visualStartMinutes !== null && visualEndMinutes !== null) {
		const clampedStart = clampMinutes(visualStartMinutes);
		const clampedEnd = clampMinutes(visualEndMinutes);
		visualStartMinutes = Math.min(clampedStart, clampedEnd);
		visualEndMinutes = Math.max(clampedStart, clampedEnd);
	}

	const visualTop =
		visualStartMinutes !== null
			? (visualStartMinutes / slotMinutes) * slotHeight
			: (placementStartMinutes / slotMinutes) * slotHeight;
	const visualHeight =
		visualStartMinutes !== null && visualEndMinutes !== null
			? Math.max(0, (visualEndMinutes - visualStartMinutes) / slotMinutes) * slotHeight
			: Math.max(0, (placementEndMinutes - placementStartMinutes) / slotMinutes) * slotHeight;

	return {
		labelStartMinutes,
		labelEndMinutes,
		visualTop,
		visualHeight,
	};
};

type TimedEventRenderModel = {
	dateKey: string;
	draggable: boolean;
	eventColor: string;
	isDraggingEvent: boolean;
	visualTop: number;
	visualHeight: number;
	left: number;
	width: number;
	startLabel: string;
	endLabel: string;
};

export type TimedEventRenderEntry = {
	placement: TimedEventPlacement;
	model: TimedEventRenderModel;
};

export const buildTimedDragAnchor = (
	dateKey: string,
	placement: TimedEventPlacement,
): TimedDragAnchor => ({
	dateKey,
	startMinutes: placement.startMinutes,
});

type TimedRenderSharedParams = {
	slotMinutes: number;
	slotHeight: number;
	columnCount?: number;
	timedResizingId?: string | null;
	timedDraggingId?: string | null;
	timedResizeRange: TimeSelectionRange | null;
	timedDragRange: TimeSelectionRange | null;
	showTimedDrag: boolean;
	defaultEventColor?: string;
	normalizeEventColor?: (color?: string | null) => string | null;
	formatTime?: (minutes: number) => string;
};

type BuildTimedEventRenderModelParams = TimedRenderSharedParams & {
	placement: TimedEventPlacement;
	dateKey: string;
};

/** Computes position, time labels, and drag/resize preview geometry for one timed placement. */
export const buildTimedEventRenderModel = ({
	placement,
	dateKey,
	slotMinutes,
	slotHeight,
	columnCount = 1,
	timedResizingId,
	timedDraggingId,
	timedResizeRange,
	timedDragRange,
	showTimedDrag,
	defaultEventColor = DEFAULT_EVENT_COLOR,
	normalizeEventColor: normalizeColor = normalizeEventColor,
	formatTime: formatTimeLabel = formatTime,
}: BuildTimedEventRenderModelParams): TimedEventRenderModel | null => {
	const isResizingEvent = timedResizingId === placement.segment.id && Boolean(timedResizeRange);
	const resizeRangeKeys = timedResizeRange
		? normalizeDateRangeKeys(timedResizeRange.startDateKey, timedResizeRange.endDateKey)
		: null;
	if (
		isResizingEvent &&
		resizeRangeKeys &&
		(compareDateKey(dateKey, resizeRangeKeys.startKey) < 0 ||
			compareDateKey(dateKey, resizeRangeKeys.endKey) > 0)
	) {
		return null;
	}

	const isDraggingEvent = timedDraggingId === placement.segment.id;
	const dragRangeKeys = timedDragRange
		? normalizeDateRangeKeys(timedDragRange.startDateKey, timedDragRange.endDateKey)
		: null;
	const isInDragRange =
		isDraggingEvent &&
		showTimedDrag &&
		timedDragRange !== null &&
		dragRangeKeys !== null &&
		compareDateKey(dateKey, dragRangeKeys.startKey) >= 0 &&
		compareDateKey(dateKey, dragRangeKeys.endKey) <= 0;

	const draggable = canMoveEvent(placement.segment.event);
	const eventColor = normalizeColor(placement.segment.event.color) ?? defaultEventColor;
	const eventStartMinutes = toMinutes(placement.segment.event.startTime) ?? placement.startMinutes;
	const eventEndMinutes =
		toMinutes(placement.segment.event.endTime, { allow24: true }) ?? placement.endMinutes;
	const dragStartMinutes =
		isInDragRange && timedDragRange && dragRangeKeys
			? dateKey === dragRangeKeys.startKey
				? timedDragRange.startMinutes
				: 0
			: null;
	const dragEndMinutes =
		isInDragRange && timedDragRange && dragRangeKeys
			? dateKey === dragRangeKeys.endKey
				? timedDragRange.endMinutes
				: MINUTES_IN_DAY
			: null;

	const visualState = deriveTimedEventVisualState({
		cellDateKey: dateKey,
		eventStartMinutes,
		eventEndMinutes,
		placementStartMinutes: placement.startMinutes,
		placementEndMinutes: placement.endMinutes,
		slotMinutes,
		slotHeight,
		isResizingEvent,
		timedDragStartMinutes: dragStartMinutes,
		timedDragEndMinutes: dragEndMinutes,
		timedResizeRange,
		resizeRangeKeys,
	});
	const dayColumnWidth = 100 / Math.max(1, columnCount);
	const width = dayColumnWidth / Math.max(1, placement.columnCount);
	const left = dayColumnWidth * placement.dayOffset + width * placement.column;

	return {
		dateKey,
		draggable,
		eventColor,
		isDraggingEvent,
		visualTop: visualState.visualTop,
		visualHeight: visualState.visualHeight,
		left,
		width,
		startLabel: formatTimeLabel(visualState.labelStartMinutes),
		endLabel: formatTimeLabel(visualState.labelEndMinutes),
	};
};

type BuildTimedEventRenderEntriesParams = TimedRenderSharedParams & {
	timedEvents: TimedEventPlacement[];
	dateKeys: string[];
};

export const buildTimedEventRenderEntries = ({
	timedEvents,
	dateKeys,
	...shared
}: BuildTimedEventRenderEntriesParams): TimedEventRenderEntry[] => {
	const entries: TimedEventRenderEntry[] = [];
	const columnCount = shared.columnCount ?? Math.max(1, dateKeys.length);
	for (const placement of timedEvents) {
		const dateKey = dateKeys[placement.dayOffset];
		if (!dateKey) continue;
		const model = buildTimedEventRenderModel({
			placement,
			dateKey,
			...shared,
			columnCount,
		});
		if (!model) continue;
		entries.push({ placement, model });
	}
	return entries;
};

import { resolveNormalizedEventDateRange } from '../../../shared/event/date-range';
import { buildLocatedEventEntries } from '../../../shared/event/located-event-entries';
import {
	addDays,
	compareDateKey,
	diffInDays,
	formatDateKey,
	MINUTES_IN_DAY,
	parseDateKey,
	toMinutes,
} from '../../../shared/event/model-utils';
import type { EditableEventResponse } from '../../../shared/event/types';
import type { EventSegment } from '../../types';
import type { DayCellData } from '../../utils/date-grid';
import { buildEventSegments } from '../../utils/month-event-rows';

export const getShiftedDateRange = (
	startKey: string,
	endKey: string,
	targetStartKey: string,
): { start: string; end: string } => {
	const baseStartDate = parseDateKey(startKey);
	const baseEndDate = parseDateKey(endKey);
	const targetStartDate = parseDateKey(targetStartKey);
	const offset = diffInDays(baseStartDate, targetStartDate);
	return {
		start: formatDateKey(addDays(baseStartDate, offset)),
		end: formatDateKey(addDays(baseEndDate, offset)),
	};
};

export const deriveGridByIndex = (grid: DayCellData[]) =>
	grid.map((cell) => ({
		date: cell.date,
		key: formatDateKey(cell.date),
		inMonth: cell.inMonth,
	}));

export const deriveIndexByDateKey = (gridByIndex: Array<{ key: string }>) =>
	new Map(gridByIndex.map((cell, index) => [cell.key, index]));

export const buildEventSegmentsWithLocations = (
	events: EditableEventResponse[],
	grid: DayCellData[],
): EventSegment[] => {
	const entries = buildLocatedEventEntries(events);
	const locationById = new Map(entries.map((entry) => [entry.id, entry.location]));
	return buildEventSegments(
		entries.map((entry) => entry.event),
		grid,
	).map((segment) => ({
		id: segment.event.id ?? '',
		event: segment.event,
		location: locationById.get(segment.event.id ?? '') ?? {
			file: { path: '' },
			lineNumber: undefined,
		},
		start: segment.start,
		end: segment.end,
		actualStart: segment.actualStart,
		actualEnd: segment.actualEnd,
		span: segment.span,
		startIndex: segment.startIndex,
		endIndex: segment.endIndex,
	}));
};

const deriveDragRange = (dragging: EventSegment | null, dragHoverDateKey: string | null) => {
	if (!dragging || !dragHoverDateKey) return null;
	const normalizedRange = resolveNormalizedEventDateRange(dragging.event);
	const baseStart = normalizedRange?.startKey ?? dragging.event.date ?? dragging.start;
	const baseEnd =
		normalizedRange?.endKey ?? dragging.event.endDate ?? dragging.event.date ?? dragging.end;
	return getShiftedDateRange(baseStart, baseEnd, dragHoverDateKey);
};

const deriveResizeRange = (resizing: EventSegment | null, resizeHoverDateKey: string | null) => {
	if (!resizing || !resizeHoverDateKey) return null;
	const baseStart = resizing.event.date ?? resizing.start;
	let end = resizeHoverDateKey;
	if (compareDateKey(end, baseStart) < 0) {
		end = baseStart;
	}
	if (!resizing.event.allDay) {
		const startMinutes = toMinutes(resizing.event.startTime);
		const endMinutes = toMinutes(resizing.event.endTime, { allow24: true });
		if (
			startMinutes !== null &&
			endMinutes !== null &&
			endMinutes !== 0 &&
			endMinutes !== MINUTES_IN_DAY &&
			startMinutes >= endMinutes
		) {
			const minEndKey = formatDateKey(addDays(parseDateKey(baseStart), 1));
			if (compareDateKey(end, minEndKey) < 0) {
				end = minEndKey;
			}
		}
	}
	return { start: baseStart, end };
};

const computeDragHoverIndex = (
	dragHoverDateKey: string | null,
	indexByDateKey: Map<string, number>,
) => {
	if (!dragHoverDateKey) return null;
	const index = indexByDateKey.get(dragHoverDateKey);
	return index === undefined ? null : index;
};

export const deriveDragAndResizeState = (
	dragging: EventSegment | null,
	dragHoverDateKey: string | null,
	resizing: EventSegment | null,
	resizeHoverDateKey: string | null,
	indexByDateKey: Map<string, number>,
) => {
	const dragRange = deriveDragRange(dragging, dragHoverDateKey);
	const resizeRange = deriveResizeRange(resizing, resizeHoverDateKey);
	const dragHoverIndex = computeDragHoverIndex(dragHoverDateKey, indexByDateKey);
	return { dragRange, resizeRange, dragHoverIndex };
};

export const deriveSelectionRange = (
	selection: {
		startDateKey: string | null;
		endDateKey: string | null;
	},
	indexByDateKey: Map<string, number>,
) => {
	if (!selection.startDateKey || !selection.endDateKey) return null;
	const startIndex = indexByDateKey.get(selection.startDateKey);
	const endIndex = indexByDateKey.get(selection.endDateKey);
	if (startIndex === undefined || endIndex === undefined) return null;
	if (startIndex <= endIndex) {
		return { startIndex, endIndex };
	}
	return { startIndex: endIndex, endIndex: startIndex };
};

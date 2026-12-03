import { compareDateKey, MINUTES_IN_DAY } from '../event/model-utils';
import type { TimeSelectionRange } from '../event/types';

export type TimeGridOverlaySegment = {
	columnIndex: number;
	startMinutes: number;
	endMinutes: number;
};

type ResolvedGridRangeBounds = {
	startIndex: number;
	endIndex: number;
	startsBeforeGrid?: boolean;
	endsAfterGrid?: boolean;
};

export type DateRangeKeys = {
	startKey: string;
	endKey: string;
};

export const normalizeDateRangeKeys = (startKey: string, endKey: string): DateRangeKeys => {
	if (compareDateKey(startKey, endKey) <= 0) {
		return { startKey, endKey };
	}
	return { startKey: endKey, endKey: startKey };
};

export const resolveRangeBounds = (
	dateKeys: string[],
	startKey: string,
	endKey: string,
): ResolvedGridRangeBounds | null => {
	const firstKey = dateKeys[0];
	const lastKey = dateKeys[dateKeys.length - 1];
	if (!firstKey || !lastKey) return null;
	const normalized = normalizeDateRangeKeys(startKey, endKey);
	const startsBeforeGrid = compareDateKey(normalized.startKey, firstKey) < 0;
	const endsAfterGrid = compareDateKey(normalized.endKey, lastKey) > 0;
	let startIndex = dateKeys.findIndex((key) => key === normalized.startKey);
	let endIndex = dateKeys.findIndex((key) => key === normalized.endKey);

	if (startIndex < 0 && endIndex < 0) {
		const fullyBefore = compareDateKey(normalized.endKey, firstKey) < 0;
		const fullyAfter = compareDateKey(normalized.startKey, lastKey) > 0;
		return fullyBefore || fullyAfter
			? null
			: {
					startIndex: 0,
					endIndex: dateKeys.length - 1,
					startsBeforeGrid,
					endsAfterGrid,
				};
	}

	if (startIndex < 0) {
		startIndex = startsBeforeGrid ? 0 : dateKeys.length - 1;
	}
	if (endIndex < 0) {
		endIndex = endsAfterGrid ? dateKeys.length - 1 : 0;
	}

	return {
		startIndex: Math.min(startIndex, endIndex),
		endIndex: Math.max(startIndex, endIndex),
		startsBeforeGrid,
		endsAfterGrid,
	};
};

export const buildBoundedRangeSegments = (
	bounds: ResolvedGridRangeBounds | null,
	range: TimeSelectionRange | null,
): TimeGridOverlaySegment[] => {
	if (!bounds || !range) return [];
	const segments: TimeGridOverlaySegment[] = [];
	for (let columnIndex = bounds.startIndex; columnIndex <= bounds.endIndex; columnIndex += 1) {
		const isStart = columnIndex === bounds.startIndex;
		const isEnd = columnIndex === bounds.endIndex;
		segments.push({
			columnIndex,
			startMinutes: isStart && !bounds.startsBeforeGrid ? range.startMinutes : 0,
			endMinutes: isEnd && !bounds.endsAfterGrid ? range.endMinutes : MINUTES_IN_DAY,
		});
	}
	return segments;
};

type ResolveGridOverlayStateParams = {
	dateKeys: string[];
	selectionRange: TimeSelectionRange | null;
	timedDragRange: TimeSelectionRange | null;
};

type GridOverlayState = {
	selectionSegments: TimeGridOverlaySegment[];
	timedDragSegments: TimeGridOverlaySegment[];
	showTimedDrag: boolean;
};

/** Derives selection and drag preview overlays for 1- or multi-column time grids. */
export const resolveGridOverlayState = ({
	dateKeys,
	selectionRange,
	timedDragRange,
}: ResolveGridOverlayStateParams): GridOverlayState => {
	const selectionBounds = selectionRange
		? resolveRangeBounds(dateKeys, selectionRange.startDateKey, selectionRange.endDateKey)
		: null;
	const selectionSegments = buildBoundedRangeSegments(selectionBounds, selectionRange);

	const dragBounds = timedDragRange
		? resolveRangeBounds(dateKeys, timedDragRange.startDateKey, timedDragRange.endDateKey)
		: null;
	const timedDragSegments = buildBoundedRangeSegments(dragBounds, timedDragRange);

	return {
		selectionSegments,
		timedDragSegments,
		showTimedDrag: timedDragSegments.length > 0,
	};
};

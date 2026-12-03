import {
	clampMinutes,
	compareDateKey,
	isSameDay,
	MINUTES_IN_DAY,
	resolveEffectiveTimedEventRange,
	toMinutes,
} from '../event/model-utils';
import type { EventSegment, TimedEventPlacement, TimeSelectionRange } from '../event/types';
import { normalizeDateRangeKeys } from './overlay-model';

type TimedColumnEntry = {
	segment: EventSegment;
	dayOffset: number;
	startMinutes: number;
	endMinutes: number;
};

type BuildTimedEntriesParams = {
	segments: EventSegment[];
	dayKey: string;
	dayOffset: number;
	timedResizing: EventSegment | null;
	timedResizeRange: TimeSelectionRange | null;
};

type DeriveNowIndicatorStateParams = {
	dates: Date[];
	isToday?: (date: Date) => boolean;
	now: Date;
	slotMinutes: number;
	slotHeight: number;
};

const getDurationMinutes = (start: number, end: number) => Math.max(0, end - start);

export const assignColumns = (entries: TimedColumnEntry[]): TimedEventPlacement[] => {
	if (entries.length === 0) return [];
	const sorted = [...entries].sort((a, b) => {
		if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
		const aDuration = getDurationMinutes(a.startMinutes, a.endMinutes);
		const bDuration = getDurationMinutes(b.startMinutes, b.endMinutes);
		if (aDuration !== bDuration) return bDuration - aDuration;
		return a.segment.event.title.localeCompare(b.segment.event.title);
	});

	const result: TimedEventPlacement[] = [];
	let clusterStartIndex = 0;
	let clusterEndMinutes = -1;
	let columnEndMinutes: number[] = [];

	const finalizeCluster = (endExclusive: number, columnCount: number) => {
		for (let i = clusterStartIndex; i < endExclusive; i += 1) {
			const placement = result[i];
			if (placement) {
				placement.columnCount = columnCount;
			}
		}
	};

	for (const entry of sorted) {
		if (result.length > clusterStartIndex && entry.startMinutes >= clusterEndMinutes) {
			finalizeCluster(result.length, columnEndMinutes.length);
			clusterStartIndex = result.length;
			clusterEndMinutes = -1;
			columnEndMinutes = [];
		}

		let assignedColumn = columnEndMinutes.findIndex((colEnd) => colEnd <= entry.startMinutes);
		if (assignedColumn === -1) {
			assignedColumn = columnEndMinutes.length;
			columnEndMinutes.push(entry.endMinutes);
		} else {
			columnEndMinutes[assignedColumn] = entry.endMinutes;
		}
		clusterEndMinutes = Math.max(clusterEndMinutes, entry.endMinutes);

		result.push({
			segment: entry.segment,
			dayOffset: entry.dayOffset,
			startMinutes: entry.startMinutes,
			endMinutes: entry.endMinutes,
			column: assignedColumn,
			columnCount: 1,
		});
	}

	finalizeCluster(result.length, columnEndMinutes.length);
	return result;
};

const removeEntriesBySegmentId = (
	entries: Array<{ segment: EventSegment }>,
	segmentId: string,
): void => {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		if (entries[index]?.segment.id === segmentId) {
			entries.splice(index, 1);
		}
	}
};

export const buildTimedDayEntries = ({
	segments,
	dayKey,
	dayOffset,
	timedResizing,
	timedResizeRange,
}: BuildTimedEntriesParams): TimedEventPlacement[] => {
	const entries: TimedColumnEntry[] = [];
	const pushEntry = (segment: EventSegment, startMinutes: number, endMinutes: number) => {
		const clampedStart = clampMinutes(startMinutes);
		const clampedEnd = clampMinutes(endMinutes);
		// Hide zero-length slices (e.g. next-day 00:00 tail segments).
		if (clampedEnd <= clampedStart) {
			return;
		}
		entries.push({
			segment,
			dayOffset,
			startMinutes: clampedStart,
			endMinutes: clampedEnd,
		});
	};

	for (const segment of segments) {
		const range = resolveEffectiveTimedEventRange(segment.event);
		if (!range) continue;
		if (compareDateKey(dayKey, range.startKey) < 0 || compareDateKey(dayKey, range.endKey) > 0) {
			continue;
		}
		const isStartDay = dayKey === range.startKey;
		const isEndDay = dayKey === range.endKey;
		const startMinutes = isStartDay ? range.startMinutes : 0;
		const endMinutes = isEndDay ? range.endMinutes : MINUTES_IN_DAY;
		pushEntry(segment, startMinutes, endMinutes);
	}

	if (timedResizing && timedResizeRange) {
		const { startKey: rangeStartKey, endKey: rangeEndKey } = normalizeDateRangeKeys(
			timedResizeRange.startDateKey,
			timedResizeRange.endDateKey,
		);
		removeEntriesBySegmentId(entries, timedResizing.id);
		if (compareDateKey(dayKey, rangeStartKey) >= 0 && compareDateKey(dayKey, rangeEndKey) <= 0) {
			const startMinutes =
				dayKey === rangeStartKey ? (toMinutes(timedResizing.event.startTime) ?? 0) : 0;
			const endMinutes = dayKey === rangeEndKey ? timedResizeRange.endMinutes : MINUTES_IN_DAY;
			pushEntry(timedResizing, startMinutes, endMinutes);
		}
	}

	return assignColumns(entries);
};

export const deriveNowIndicatorState = ({
	dates,
	isToday,
	now,
	slotMinutes,
	slotHeight,
}: DeriveNowIndicatorStateParams) => {
	const isCurrentDay = isToday ?? ((date: Date) => isSameDay(date, now));
	const todayIndex = dates.findIndex((date) => isCurrentDay(date));
	const showNowIndicator = todayIndex >= 0 && todayIndex < dates.length;
	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	return {
		todayIndex,
		showNowIndicator,
		nowTop: (nowMinutes / slotMinutes) * slotHeight,
	};
};

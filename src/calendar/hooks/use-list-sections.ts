import {
	compareDateKey,
	MINUTES_IN_DAY,
	resolveEffectiveTimedEventRange,
} from '../../shared/event/model-utils';
import type { EditableEventResponse } from '../../shared/event/types';
import {
	buildEventSegmentsWithLocations,
	deriveGridByIndex,
} from '../services/interaction/derivers';
import type { EventSegment } from '../types';
import { buildWeekGrid } from '../utils/date-grid';
import { useMemo } from 'preact/hooks';

type ListTimedEntry = {
	segment: EventSegment;
	startMinutes: number;
	endMinutes: number;
};

type ListSection = {
	date: Date;
	key: string;
	allDay: EventSegment[];
	timed: ListTimedEntry[];
};

const resolveSegmentRange = (
	segment: EventSegment,
	gridByIndex: Array<{ key: string }>,
	indexByDateKey: Map<string, number>,
) => {
	let startIndex = segment.startIndex;
	let endIndex = segment.endIndex;
	const hasAccurateIndex =
		startIndex >= 0 &&
		endIndex >= startIndex &&
		gridByIndex[startIndex]?.key === segment.start &&
		gridByIndex[endIndex]?.key === segment.end;
	if (!hasAccurateIndex) {
		const fallbackStart = indexByDateKey.get(segment.start);
		const fallbackEnd = indexByDateKey.get(segment.end);
		if (fallbackStart === undefined || fallbackEnd === undefined) return null;
		startIndex = fallbackStart;
		endIndex = fallbackEnd;
	}
	return { startIndex, endIndex };
};

type EffectiveTimedRange = NonNullable<ReturnType<typeof resolveEffectiveTimedEventRange>>;

const resolveTimedDisplayRangeForDay = (
	effectiveRange: EffectiveTimedRange,
	dayKey: string,
): { startMinutes: number; endMinutes: number } => {
	const startMinutes = dayKey === effectiveRange.startKey ? effectiveRange.startMinutes : 0;
	const endMinutes =
		compareDateKey(dayKey, effectiveRange.endKey) < 0 ? MINUTES_IN_DAY : effectiveRange.endMinutes;
	return { startMinutes, endMinutes };
};

export const buildListSections = (
	gridByIndex: Array<{ date: Date; key: string }>,
	segments: EventSegment[],
): ListSection[] => {
	const sections: ListSection[] = gridByIndex.map((cell) => ({
		date: cell.date,
		key: cell.key,
		allDay: [],
		timed: [],
	}));
	if (sections.length === 0) return sections;

	const indexByDateKey = new Map(gridByIndex.map((cell, index) => [cell.key, index]));
	const maxIndex = sections.length - 1;

	for (const segment of segments) {
		const range = resolveSegmentRange(segment, gridByIndex, indexByDateKey);
		if (!range) continue;
		const startIndex = Math.max(0, range.startIndex);
		const endIndex = Math.min(maxIndex, range.endIndex);
		if (startIndex > endIndex) continue;
		const effectiveRange = segment.event.allDay
			? null
			: resolveEffectiveTimedEventRange(segment.event);
		for (let index = startIndex; index <= endIndex; index += 1) {
			const section = sections[index];
			if (!section) continue;
			if (!effectiveRange) {
				section.allDay.push(segment);
			} else {
				const { startMinutes, endMinutes } = resolveTimedDisplayRangeForDay(
					effectiveRange,
					section.key,
				);
				section.timed.push({
					segment,
					startMinutes,
					endMinutes,
				});
			}
		}
	}

	for (const section of sections) {
		section.timed.sort(
			(a, b) =>
				a.startMinutes - b.startMinutes ||
				a.endMinutes - b.endMinutes ||
				a.segment.event.title.toLowerCase().localeCompare(b.segment.event.title.toLowerCase()),
		);
	}

	return sections;
};

export const useListSections = (
	events: EditableEventResponse[],
	currentDate: Date,
): ListSection[] => {
	const weekGrid = useMemo(() => buildWeekGrid(currentDate, 0), [currentDate]);
	const gridByIndex = useMemo(() => deriveGridByIndex(weekGrid), [weekGrid]);
	const eventSegments = useMemo(
		() => buildEventSegmentsWithLocations(events, weekGrid),
		[events, weekGrid],
	);

	return useMemo(() => buildListSections(gridByIndex, eventSegments), [eventSegments, gridByIndex]);
};

import { toMinutes } from '../../shared/event/model-utils';
import type { EventSegment, WeekDayKey, WeekEventLayout, WeekEventPlacement } from '../types';
import { compareEventTimeMinutesThenTitle } from './event-order';
import { MinHeap } from './min-heap';

type SelectionRange = { startIndex: number; endIndex: number };
export type SelectionSpan = { columnStart: number; span: number };

const EMPTY_HIDDEN_COUNTS: Record<WeekDayKey, number> = {
	0: 0,
	1: 0,
	2: 0,
	3: 0,
	4: 0,
	5: 0,
	6: 0,
};

export const getWeekBounds = (weekIndex: number) => {
	const weekStartIndex = weekIndex * 7;
	const weekEndIndex = weekStartIndex + 6;
	return { weekStartIndex, weekEndIndex };
};

export const getWeekCells = <T>(cells: T[], weekStartIndex: number, weekLength = 7): T[] =>
	cells.slice(weekStartIndex, weekStartIndex + weekLength);

export const getSelectionSpanForWeek = (
	selectionRange: SelectionRange | null,
	weekStartIndex: number,
	weekEndIndex: number,
): SelectionSpan | null => {
	if (!selectionRange) return null;
	const clampedStart = Math.max(selectionRange.startIndex, weekStartIndex);
	const clampedEnd = Math.min(selectionRange.endIndex, weekEndIndex);
	if (clampedStart > clampedEnd) return null;
	return {
		columnStart: clampedStart - weekStartIndex + 1,
		span: clampedEnd - clampedStart + 1,
	};
};

const clampToWeek = (
	startIndex: number,
	endIndex: number,
	weekStartIndex: number,
	weekEndIndex: number,
) => {
	const clampedStart = Math.max(startIndex, weekStartIndex);
	const clampedEnd = Math.min(endIndex, weekEndIndex);
	return { clampedStart, clampedEnd };
};

const compareWeekLayoutItems = (a: WeekLayoutItem, b: WeekLayoutItem) => {
	if (a.segment.startIndex !== b.segment.startIndex) {
		return a.segment.startIndex - b.segment.startIndex;
	}
	if (a.segment.span !== b.segment.span) {
		return b.segment.span - a.segment.span;
	}
	return compareEventTimeMinutesThenTitle(
		toMinutes(a.segment.event.startTime),
		toMinutes(b.segment.event.startTime),
		a.segment.event.title,
		b.segment.event.title,
	);
};

const createHiddenCounts = () => ({ ...EMPTY_HIDDEN_COUNTS });

const incrementHiddenCountsForSpan = (
	hiddenCountsByDay: Record<WeekDayKey, number>,
	startIndex: number,
	endIndex: number,
	weekStartIndex: number,
	weekEndIndex: number,
) => {
	const { clampedStart, clampedEnd } = clampToWeek(
		startIndex,
		endIndex,
		weekStartIndex,
		weekEndIndex,
	);
	if (clampedStart > clampedEnd) return;
	for (let index = clampedStart; index <= clampedEnd; index += 1) {
		const dayOffset = index - weekStartIndex;
		if (dayOffset < 0 || dayOffset > 6) continue;
		hiddenCountsByDay[dayOffset as WeekDayKey] += 1;
	}
};

type WeekLayoutItem = {
	segment: EventSegment;
	clampedStart: number;
	clampedEnd: number;
	columnStart: number;
	spanInWeek: number;
	isSpanStart: boolean;
	isSpanEnd: boolean;
	isActualEnd: boolean;
};

type ActiveWeekRow = {
	endIndex: number;
	rowIndex: number;
};

export const getWeekEventLayout = (
	eventSegments: EventSegment[],
	weekStartIndex: number,
	weekEndIndex: number,
	rowCapacity: number,
): WeekEventLayout => {
	const hiddenCountsByDay = createHiddenCounts();
	const items: WeekLayoutItem[] = [];

	for (const segment of eventSegments) {
		if (segment.endIndex < weekStartIndex || segment.startIndex > weekEndIndex) continue;
		const { clampedStart, clampedEnd } = clampToWeek(
			segment.startIndex,
			segment.endIndex,
			weekStartIndex,
			weekEndIndex,
		);
		if (clampedStart > clampedEnd) continue;
		if (rowCapacity <= 0) {
			incrementHiddenCountsForSpan(
				hiddenCountsByDay,
				segment.startIndex,
				segment.endIndex,
				weekStartIndex,
				weekEndIndex,
			);
			continue;
		}
		const columnStart = clampedStart - weekStartIndex + 1;
		const spanInWeek = clampedEnd - clampedStart + 1;
		const isActualStart =
			segment.startIndex === clampedStart &&
			(!segment.actualStart || segment.actualStart === segment.start);
		const isActualEnd =
			segment.endIndex === clampedEnd && (!segment.actualEnd || segment.actualEnd === segment.end);
		items.push({
			segment,
			clampedStart,
			clampedEnd,
			columnStart,
			spanInWeek,
			isSpanStart: isActualStart,
			isSpanEnd: isActualEnd,
			isActualEnd,
		});
	}

	if (rowCapacity <= 0) {
		return {
			rowCapacity,
			weekRowCount: 0,
			multiDayPlacements: [],
			singleDayPlacements: [],
			hiddenCountsByDay,
		};
	}

	items.sort(compareWeekLayoutItems);

	const activeRows = new MinHeap<ActiveWeekRow>(
		(left, right) => left.endIndex - right.endIndex || left.rowIndex - right.rowIndex,
	);
	const availableRows = new MinHeap<number>((left, right) => left - right);
	let weekRowCount = 0;
	const multiDayPlacements: WeekEventPlacement[] = [];
	const singleDayPlacements: WeekEventPlacement[] = [];

	for (const item of items) {
		while ((activeRows.peek()?.endIndex ?? Number.POSITIVE_INFINITY) < item.clampedStart) {
			const expired = activeRows.pop();
			if (expired) availableRows.push(expired.rowIndex);
		}
		let rowIndex = availableRows.pop();
		if (rowIndex === undefined) {
			rowIndex = weekRowCount;
			weekRowCount += 1;
		}
		activeRows.push({ endIndex: item.clampedEnd, rowIndex });
		if (rowIndex >= rowCapacity) {
			incrementHiddenCountsForSpan(
				hiddenCountsByDay,
				item.segment.startIndex,
				item.segment.endIndex,
				weekStartIndex,
				weekEndIndex,
			);
			continue;
		}
		const placement: WeekEventPlacement = {
			segment: item.segment,
			weekRow: rowIndex,
			columnStart: item.columnStart,
			spanInWeek: item.spanInWeek,
			isSpanStart: item.isSpanStart,
			isSpanEnd: item.isSpanEnd,
			isActualEnd: item.isActualEnd,
		};
		if (item.segment.span <= 1) {
			singleDayPlacements.push(placement);
			continue;
		}
		multiDayPlacements.push(placement);
	}

	return {
		rowCapacity,
		weekRowCount,
		multiDayPlacements,
		singleDayPlacements,
		hiddenCountsByDay,
	};
};

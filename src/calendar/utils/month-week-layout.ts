import type { EventSegment, WeekDayKey, WeekEventLayout, WeekEventPlacement } from '../types';
import { EVENT_ROW_GAP, EVENT_ROW_HEIGHT } from './month-calendar-utils';
import { getWeekEventLayout } from './week-event-layout';

export const MONTH_EVENT_TOP_PADDING = 2;
export const MONTH_MORE_ROW_MIN_HEIGHT = 18;

const WEEK_DAY_KEYS: readonly WeekDayKey[] = [0, 1, 2, 3, 4, 5, 6];

export type MonthWeekRowCapacities = {
	maxRowsWithoutOverflow: number;
	maxEventRowsWithOverflow: number;
};

export type MonthWeekGridRowLayout = {
	gridTemplateRows: string;
	moreRowGridRow: number;
};

export type MonthWeekVisibleLayout = {
	layout: WeekEventLayout;
	hasOverflow: boolean;
	gridTemplateRows: string;
	moreRowGridRow: number;
};

export const calculateMonthWeekRowCapacities = (
	availableHeight: number,
): MonthWeekRowCapacities => {
	const clampedHeight = Math.max(0, availableHeight);
	const rowStep = EVENT_ROW_HEIGHT + EVENT_ROW_GAP;
	const maxRowsWithoutOverflow = Math.max(0, Math.floor((clampedHeight + EVENT_ROW_GAP) / rowStep));
	const maxEventRowsWithOverflow =
		clampedHeight >= MONTH_MORE_ROW_MIN_HEIGHT
			? Math.min(
					maxRowsWithoutOverflow,
					Math.max(0, Math.floor((clampedHeight - MONTH_MORE_ROW_MIN_HEIGHT) / rowStep)),
				)
			: 0;

	return {
		maxRowsWithoutOverflow,
		maxEventRowsWithOverflow,
	};
};

export const getWeekGridRowLayout = (
	maxEventRowsWithOverflow: number,
	weekRowCount: number,
	hasOverflow: boolean,
): MonthWeekGridRowLayout => {
	if (!hasOverflow) {
		const visibleRowCount = Math.max(1, weekRowCount);
		return {
			gridTemplateRows: `repeat(${visibleRowCount}, ${EVENT_ROW_HEIGHT}px)`,
			moreRowGridRow: visibleRowCount,
		};
	}
	const eventRowCount = Math.max(0, maxEventRowsWithOverflow);
	if (eventRowCount === 0) {
		return {
			gridTemplateRows: 'minmax(0, 1fr)',
			moreRowGridRow: 1,
		};
	}
	return {
		gridTemplateRows: `repeat(${eventRowCount}, ${EVENT_ROW_HEIGHT}px) minmax(0, 1fr)`,
		moreRowGridRow: eventRowCount + 1,
	};
};

const placementOverlapsAnyDay = (
	placement: WeekEventPlacement,
	dayMask: ReadonlySet<WeekDayKey>,
): boolean => {
	const startOffset = placement.columnStart - 1;
	const endOffset = startOffset + placement.spanInWeek - 1;
	for (let dayOffset = startOffset; dayOffset <= endOffset; dayOffset += 1) {
		if (dayMask.has(dayOffset as WeekDayKey)) {
			return true;
		}
	}
	return false;
};

const filterLastRowPlacementsForOverflowDays = (
	placements: WeekEventPlacement[],
	overflowRowIndex: number,
	overflowDays: ReadonlySet<WeekDayKey>,
	hiddenCountsByDay: Record<WeekDayKey, number>,
): WeekEventPlacement[] => {
	const retained: WeekEventPlacement[] = [];
	for (const placement of placements) {
		if (
			placement.weekRow === overflowRowIndex &&
			placementOverlapsAnyDay(placement, overflowDays)
		) {
			const startOffset = placement.columnStart - 1;
			const endOffset = startOffset + placement.spanInWeek - 1;
			for (let dayOffset = startOffset; dayOffset <= endOffset; dayOffset += 1) {
				if (dayOffset >= 0 && dayOffset <= 6) {
					hiddenCountsByDay[dayOffset as WeekDayKey] += 1;
				}
			}
			continue;
		}
		retained.push(placement);
	}
	return retained;
};

export const resolveMonthWeekVisibleLayout = (
	eventSegments: EventSegment[],
	weekStartIndex: number,
	weekEndIndex: number,
	capacities: MonthWeekRowCapacities,
): MonthWeekVisibleLayout => {
	const { maxRowsWithoutOverflow, maxEventRowsWithOverflow } = capacities;
	const fullLayout = getWeekEventLayout(
		eventSegments,
		weekStartIndex,
		weekEndIndex,
		maxRowsWithoutOverflow,
	);

	const overflowDays = new Set<WeekDayKey>();
	for (const dayKey of WEEK_DAY_KEYS) {
		if ((fullLayout.hiddenCountsByDay[dayKey] ?? 0) > 0) {
			overflowDays.add(dayKey);
		}
	}

	if (overflowDays.size === 0) {
		const { gridTemplateRows, moreRowGridRow } = getWeekGridRowLayout(
			maxEventRowsWithOverflow,
			fullLayout.weekRowCount,
			false,
		);
		return {
			layout: fullLayout,
			hasOverflow: false,
			gridTemplateRows,
			moreRowGridRow,
		};
	}

	if (maxEventRowsWithOverflow >= maxRowsWithoutOverflow) {
		const { gridTemplateRows, moreRowGridRow } = getWeekGridRowLayout(
			maxEventRowsWithOverflow,
			fullLayout.weekRowCount,
			true,
		);
		return {
			layout: fullLayout,
			hasOverflow: true,
			gridTemplateRows,
			moreRowGridRow,
		};
	}

	const hiddenCountsByDay: Record<WeekDayKey, number> = { ...fullLayout.hiddenCountsByDay };
	const multiDayPlacements = filterLastRowPlacementsForOverflowDays(
		fullLayout.multiDayPlacements,
		maxEventRowsWithOverflow,
		overflowDays,
		hiddenCountsByDay,
	);
	const singleDayPlacements = filterLastRowPlacementsForOverflowDays(
		fullLayout.singleDayPlacements,
		maxEventRowsWithOverflow,
		overflowDays,
		hiddenCountsByDay,
	);

	const { gridTemplateRows, moreRowGridRow } = getWeekGridRowLayout(
		maxEventRowsWithOverflow,
		fullLayout.weekRowCount,
		true,
	);

	return {
		layout: {
			...fullLayout,
			multiDayPlacements,
			singleDayPlacements,
			hiddenCountsByDay,
		},
		hasOverflow: true,
		gridTemplateRows,
		moreRowGridRow,
	};
};

import { formatDateKey } from '../../shared/event/model-utils';
import { buildTimedDayEntries } from '../../shared/time-grid/timed-events-grid';
import type { DayWeekMode, EventSegment, TimeSelectionRange, TimedEventPlacement } from '../types';

type DayKeyOffset = {
	dayKey: string;
	dayOffset: number;
};

type BuildTimedPlacementsForDaysParams = {
	days: DayKeyOffset[];
	segments: EventSegment[];
	timedResizing: EventSegment | null;
	timedResizeRange: TimeSelectionRange | null;
};

export const deriveSelectionEndIndexForMode = (mode: DayWeekMode): number =>
	mode === 'day' ? 0 : 6;

export const deriveTimedDatesForMode = (
	mode: DayWeekMode,
	grid: Array<{ date: Date }>,
	firstCell: { date: Date },
): Date[] => (mode === 'day' ? [firstCell.date] : grid.map((cell) => cell.date));

export const buildTimedPlacementsForDays = ({
	days,
	segments,
	timedResizing,
	timedResizeRange,
}: BuildTimedPlacementsForDaysParams): TimedEventPlacement[] => {
	const placements: TimedEventPlacement[] = [];
	for (const day of days) {
		placements.push(
			...buildTimedDayEntries({
				segments,
				dayKey: day.dayKey,
				dayOffset: day.dayOffset,
				timedResizing,
				timedResizeRange,
			}),
		);
	}
	return placements;
};

export const deriveTimedPlacementDays = (dates: Date[]): DayKeyOffset[] =>
	dates.map((date, dayOffset) => ({
		dayKey: formatDateKey(date),
		dayOffset,
	}));

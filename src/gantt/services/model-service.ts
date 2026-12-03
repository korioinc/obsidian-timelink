import { compareDateKey, diffInDays, parseDateKey } from '../../shared/event/model-utils';
import type {
	GanttBoardSchedule,
	GanttDayCell,
	GanttDisplayRow,
	GanttMonthCell,
	GanttYearView,
} from '../types';

const MONTH_LABELS = [
	'JAN',
	'FEB',
	'MAR',
	'APR',
	'MAY',
	'JUN',
	'JUL',
	'AUG',
	'SEP',
	'OCT',
	'NOV',
	'DEC',
];

const buildYearBoundaryDateKey = (year: number, month: number, day: number): string =>
	`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const buildMonthCells = (year: number): GanttMonthCell[] =>
	MONTH_LABELS.map((label, monthIndex) => {
		const dayCount = new Date(year, monthIndex + 1, 0).getDate();
		return {
			key: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
			label,
			dayCount,
		};
	});

const buildDayCells = (year: number, months: GanttMonthCell[]): GanttDayCell[] => {
	const dayCells: GanttDayCell[] = [];
	months.forEach((month, monthIndex) => {
		for (let day = 1; day <= month.dayCount; day += 1) {
			dayCells.push({
				key: buildYearBoundaryDateKey(year, monthIndex + 1, day),
				label: String(day),
			});
		}
	});
	return dayCells;
};

export const buildGanttYearView = (
	boards: GanttBoardSchedule[],
	year: number,
	todayDate = new Date(),
): GanttYearView => {
	const yearStartKey = buildYearBoundaryDateKey(year, 1, 1);
	const yearEndKey = buildYearBoundaryDateKey(year, 12, 31);
	const yearStartDate = parseDateKey(yearStartKey);
	const months = buildMonthCells(year);
	const dayCells = buildDayCells(year, months);
	const totalDays = dayCells.length;

	const normalizedToday = new Date(
		todayDate.getFullYear(),
		todayDate.getMonth(),
		todayDate.getDate(),
	);
	const todayDayIndex =
		normalizedToday.getFullYear() === year ? diffInDays(yearStartDate, normalizedToday) : null;

	const rows: GanttDisplayRow[] = [];
	for (const board of boards) {
		let isFirstRowForBoard = true;
		for (const row of board.rows) {
			if (
				compareDateKey(row.endKey, yearStartKey) < 0 ||
				compareDateKey(row.startKey, yearEndKey) > 0
			) {
				continue;
			}
			const clampedStartKey =
				compareDateKey(row.startKey, yearStartKey) < 0 ? yearStartKey : row.startKey;
			const clampedEndKey = compareDateKey(row.endKey, yearEndKey) > 0 ? yearEndKey : row.endKey;
			const startDayIndex = Math.max(0, diffInDays(yearStartDate, parseDateKey(clampedStartKey)));
			const endDayIndex = Math.min(
				totalDays - 1,
				diffInDays(yearStartDate, parseDateKey(clampedEndKey)),
			);
			if (endDayIndex < startDayIndex) continue;

			rows.push({
				id: row.id,
				title: row.title,
				color: row.color,
				startDayIndex,
				spanDays: endDayIndex - startDayIndex + 1,
				boardLabel: isFirstRowForBoard
					? {
							path: board.path,
							basename: board.basename,
							kanbanColor: board.kanbanColor,
						}
					: null,
			});
			isFirstRowForBoard = false;
		}
	}

	return {
		year,
		totalDays,
		months,
		dayCells,
		todayDayIndex,
		rows,
	};
};

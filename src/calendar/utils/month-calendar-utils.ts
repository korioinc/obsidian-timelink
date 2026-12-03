import { addDays } from '../../shared/event/model-utils';

export const WEEKDAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const EVENT_ROW_HEIGHT = 20;
export const EVENT_ROW_GAP = 2;

const clampIndex = (value: number, max: number): number => {
	if (Number.isNaN(value)) return 0;
	return Math.min(Math.max(0, value), max);
};

export const getMonthGridDateKeyFromPoint = (
	clientX: number,
	clientY: number,
	rect: { left: number; top: number; width: number; height: number },
	gridByIndex: Array<{ key: string }>,
): string | null => {
	if (!rect.width || !rect.height) return null;
	const colWidth = rect.width / 7;
	const rowHeight = rect.height / 6;
	const col = clampIndex(Math.floor((clientX - rect.left) / colWidth), 6);
	const row = clampIndex(Math.floor((clientY - rect.top) / rowHeight), 5);
	return gridByIndex[row * 7 + col]?.key ?? null;
};

export const formatMonthTitle = (date: Date): string => {
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const year = date.getFullYear();
	return `${month} / ${year}`;
};

export const formatWeekTitle = (date: Date): string => {
	const start = startOfWeek(date);
	const end = addDays(start, 6);
	const startYear = start.getFullYear();
	const endYear = end.getFullYear();
	const startMonth = String(start.getMonth() + 1).padStart(2, '0');
	const endMonth = String(end.getMonth() + 1).padStart(2, '0');
	const startDay = String(start.getDate()).padStart(2, '0');
	const endDay = String(end.getDate()).padStart(2, '0');

	if (startYear !== endYear) {
		return `${startMonth}/${startDay}/${startYear} - ${endMonth}/${endDay}/${endYear}`;
	}
	if (startMonth !== endMonth) {
		return `${startMonth}/${startDay} - ${endMonth}/${endDay}, ${endYear}`;
	}
	return `${startDay} - ${endDay}, ${endMonth} / ${endYear}`;
};

export const formatDayTitle = (date: Date): string => {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${month} / ${day} / ${year}`;
};

const startOfWeek = (date: Date): Date => {
	const start = new Date(date);
	const day = start.getDay();
	start.setDate(start.getDate() - day);
	start.setHours(0, 0, 0, 0);
	return start;
};

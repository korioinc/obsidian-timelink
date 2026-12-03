import type { CalendarEvent } from './types';

export const DEFAULT_EVENT_COLOR = 'var(--interactive-accent)';

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

export const isValidDateKey = (value: unknown): value is string => {
	if (typeof value !== 'string') return false;
	const match = DATE_KEY_PATTERN.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return false;
	const parsed = new Date(year, month - 1, day);
	return (
		parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
	);
};

export const formatDateKey = (date: Date): string => {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
};

export const parseDateKey = (value: string): Date => {
	const [year, month, day] = value.split('-').map(Number);
	return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
};

export const compareDateKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const normalizeRange = (anchor: string, hover: string) =>
	compareDateKey(anchor, hover) <= 0
		? { start: anchor, end: hover }
		: { start: hover, end: anchor };

export const addDays = (date: Date, days: number): Date => {
	const next = new Date(date);
	next.setDate(next.getDate() + days);
	return next;
};

export const diffInDays = (start: Date, end: Date): number => {
	const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
	const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
	return Math.floor((endUtc - startUtc) / 86400000);
};

export const isSameDay = (left: Date, right: Date): boolean =>
	left.getFullYear() === right.getFullYear() &&
	left.getMonth() === right.getMonth() &&
	left.getDate() === right.getDate();

export const normalizeEventColor = (color?: unknown): string | null => {
	if (typeof color !== 'string') return null;
	const trimmed = color.trim();
	return trimmed.length > 0 ? trimmed : null;
};

export const MINUTES_IN_DAY = 24 * 60;

export const toMinutes = (value?: unknown, options?: { allow24?: boolean }): number | null => {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	const match = TIME_PATTERN.exec(trimmed);
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (options?.allow24 && hours === 24 && minutes === 0) {
		return MINUTES_IN_DAY;
	}
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
	return hours * 60 + minutes;
};

export const clampMinutes = (value: number): number => Math.min(MINUTES_IN_DAY, Math.max(0, value));

export const formatTime = (minutes: number): string => {
	const safe = clampMinutes(minutes);
	const hours = Math.floor(safe / 60);
	const mins = safe % 60;
	return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

type EffectiveTimedEventRange = {
	startKey: string;
	endKey: string;
	startMinutes: number;
	endMinutes: number;
};

export const resolveEffectiveTimedEventRange = (
	event: Pick<CalendarEvent, 'allDay' | 'date' | 'endDate' | 'startTime' | 'endTime'>,
): EffectiveTimedEventRange | null => {
	if (event.allDay) return null;
	if (!isValidDateKey(event.date)) return null;
	const startMinutes = toMinutes(event.startTime);
	const endMinutes = toMinutes(event.endTime, { allow24: true });
	if (startMinutes === null || endMinutes === null) return null;

	const startKey = event.date;
	const rawEndDate = event.endDate ?? undefined;
	if (rawEndDate !== undefined && !isValidDateKey(rawEndDate)) {
		return null;
	}
	let endKey = rawEndDate || startKey;
	if (compareDateKey(endKey, startKey) < 0) {
		return null;
	}
	if (endKey !== startKey) {
		return { startKey, endKey, startMinutes, endMinutes };
	}
	if (endMinutes > startMinutes) {
		return { startKey, endKey, startMinutes, endMinutes };
	}
	if (!rawEndDate && endMinutes < startMinutes) {
		endKey = formatDateKey(addDays(parseDateKey(startKey), 1));
		return { startKey, endKey, startMinutes, endMinutes };
	}
	return null;
};

export const isTimedEvent = (
	event: Pick<CalendarEvent, 'allDay' | 'date' | 'endDate' | 'startTime' | 'endTime'>,
): boolean => resolveEffectiveTimedEventRange(event) !== null;

type NavigationDirection = 'next' | 'prev';
export type CalendarLikeViewMode = 'month' | 'week' | 'day' | 'list';

export const shiftDateByViewMode = (
	currentDate: Date,
	viewMode: CalendarLikeViewMode,
	direction: NavigationDirection,
): Date => {
	const delta = direction === 'next' ? 1 : -1;
	if (viewMode === 'month') {
		const targetMonth = currentDate.getMonth() + delta;
		const targetYear = currentDate.getFullYear();
		const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
		return new Date(targetYear, targetMonth, Math.min(currentDate.getDate(), maxDay));
	}
	const next = new Date(currentDate);
	if (viewMode === 'week' || viewMode === 'list') {
		next.setDate(next.getDate() + delta * 7);
		return next;
	}
	next.setDate(next.getDate() + delta);
	return next;
};

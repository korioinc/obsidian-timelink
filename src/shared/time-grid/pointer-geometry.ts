import {
	addDays,
	clampMinutes,
	compareDateKey,
	formatDateKey,
	formatTime,
	MINUTES_IN_DAY,
	normalizeRange,
	parseDateKey,
} from '../event/model-utils';
import type { CreateEventState, TimeSelectionRange, TimeSelectionState } from '../event/types';

type GridRect = {
	left: number;
	top: number;
	width: number;
	height: number;
};

const DEFAULT_STEP_MINUTES = 30;
export const TOUCH_TAP_SLOP_PX = 10;

export const exceedsTouchTapSlop = (
	startX: number,
	startY: number,
	currentX: number,
	currentY: number,
	slopPx = TOUCH_TAP_SLOP_PX,
): boolean => Math.abs(currentX - startX) > slopPx || Math.abs(currentY - startY) > slopPx;

const shiftDateKey = (dateKey: string, days: number): string => {
	if (days === 0) return dateKey;
	return formatDateKey(addDays(parseDateKey(dateKey), days));
};

export const normalizeBoundaryDateAndMinutes = (
	dateKey: string,
	minutes: number,
	clampNonNegative = false,
) => {
	const safeMinutes = clampNonNegative ? Math.max(0, minutes) : minutes;
	const dayOffset = Math.floor(safeMinutes / MINUTES_IN_DAY);
	const normalizedMinutes = safeMinutes - dayOffset * MINUTES_IN_DAY;
	return {
		dateKey: shiftDateKey(dateKey, dayOffset),
		minutes: normalizedMinutes,
	};
};

export const getMinutesFromY = (
	clientY: number,
	gridTop: number,
	slotHeight: number,
	step = DEFAULT_STEP_MINUTES,
) => {
	const relative = Math.max(0, clientY - gridTop);
	const raw = Math.floor(relative / slotHeight) * step;
	return clampMinutes(raw);
};

export const getDateKeyFromPointer = (clientX: number, gridRect: GridRect, dateKeys: string[]) => {
	if (!gridRect.width) return null;
	const columnCount = Math.max(1, dateKeys.length);
	const columnWidth = gridRect.width / columnCount;
	const rawColumn = Math.floor((clientX - gridRect.left) / columnWidth);
	const column = Math.min(columnCount - 1, Math.max(0, rawColumn));
	return dateKeys[column] ?? null;
};

type PointerStateParams = {
	clientX: number;
	clientY: number;
	rect: GridRect;
	dateKeys: string[];
	slotHeight: number;
	slotMinutes: number;
	clampToMaxStart?: boolean;
};

export const deriveTimedPointerState = ({
	clientX,
	clientY,
	rect,
	dateKeys,
	slotHeight,
	slotMinutes,
	clampToMaxStart = false,
}: PointerStateParams) => {
	const dateKey = getDateKeyFromPointer(clientX, rect, dateKeys);
	if (!dateKey) return null;
	const snapped = getMinutesFromY(clientY, rect.top, slotHeight, slotMinutes);
	const minutes = clampToMaxStart
		? Math.min(Math.max(0, MINUTES_IN_DAY - slotMinutes), snapped)
		: snapped;
	return { dateKey, minutes };
};

export const EMPTY_TIME_SELECTION: TimeSelectionState = {
	isSelecting: false,
	anchorDateKey: null,
	anchorMinutes: null,
	hoverDateKey: null,
	hoverMinutes: null,
};

export const deriveTimeSelectionStartState = (
	dateKey: string,
	minutes: number,
): TimeSelectionState => ({
	isSelecting: true,
	anchorDateKey: dateKey,
	anchorMinutes: minutes,
	hoverDateKey: dateKey,
	hoverMinutes: minutes,
});

export const patchTimeSelectionHover = (
	prev: TimeSelectionState,
	dateKey: string,
	minutes: number,
): TimeSelectionState => ({
	...prev,
	hoverDateKey: dateKey,
	hoverMinutes: minutes,
});

export const normalizeTimeSelection = (
	state: TimeSelectionState,
	step = DEFAULT_STEP_MINUTES,
): TimeSelectionRange | null => {
	if (!state.anchorDateKey || state.anchorMinutes === null) return null;
	if (!state.hoverDateKey || state.hoverMinutes === null) return null;
	const dateOrder = compareDateKey(state.anchorDateKey, state.hoverDateKey);
	const isForward = dateOrder < 0 || (dateOrder === 0 && state.anchorMinutes <= state.hoverMinutes);
	const { start, end } = normalizeRange(state.anchorDateKey, state.hoverDateKey);
	const anchorMinutes = state.anchorMinutes;
	const hoverMinutes = state.hoverMinutes;
	const rawStartMinutes = isForward ? anchorMinutes : hoverMinutes;
	const maxStartMinutes = Math.max(0, MINUTES_IN_DAY - step);
	const startMinutes = Math.min(maxStartMinutes, Math.max(0, rawStartMinutes));
	const rawEndMinutes = isForward ? hoverMinutes : anchorMinutes;
	const clampedEndMinutes = clampMinutes(rawEndMinutes);
	const endMinutes =
		start === end
			? Math.min(MINUTES_IN_DAY, Math.max(startMinutes + step, clampedEndMinutes))
			: clampedEndMinutes;
	return {
		startDateKey: start,
		endDateKey: end,
		startMinutes,
		endMinutes,
	};
};

export const buildTimedCreateModalFromRange = (
	range: TimeSelectionRange,
	options?: { taskEvent?: boolean },
): CreateEventState => {
	const normalizedEnd = normalizeBoundaryDateAndMinutes(range.endDateKey, range.endMinutes, true);
	return {
		title: '',
		startDate: range.startDateKey,
		endDate: normalizedEnd.dateKey,
		allDay: false,
		taskEvent: options?.taskEvent ?? false,
		startTime: formatTime(range.startMinutes),
		endTime: formatTime(normalizedEnd.minutes),
		isCompleted: false,
		color: '',
	};
};

type TimeSelectionPointerInfo = {
	target: HTMLDivElement;
	dateKey: string;
	minutes: number;
};

export const resolveTimeSelectionPointerInfo = ({
	event,
	dateKeys,
	slotHeight,
	stepMinutes = DEFAULT_STEP_MINUTES,
}: {
	event: PointerEvent;
	dateKeys: string[];
	slotHeight: number;
	stepMinutes?: number;
}): TimeSelectionPointerInfo | null => {
	const target = event.currentTarget as HTMLDivElement | null;
	if (!target) return null;
	const next = deriveTimedPointerState({
		clientX: event.clientX,
		clientY: event.clientY,
		rect: target.getBoundingClientRect(),
		dateKeys,
		slotHeight,
		slotMinutes: stepMinutes,
	});
	if (!next) return null;
	return { ...next, target };
};

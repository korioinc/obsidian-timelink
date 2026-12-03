import { canMoveEvent } from '../../../shared/event/event-sync';
import {
	addDays,
	compareDateKey,
	formatDateKey,
	MINUTES_IN_DAY,
	parseDateKey,
	toMinutes,
} from '../../../shared/event/model-utils';
import type { EditableEventResponse } from '../../../shared/event/types';
import type { CalendarEvent, EventSegment } from '../../types';

const resolveResizedEndDate = (
	event: CalendarEvent,
	startKey: string,
	targetEndKey: string,
): string | undefined => {
	const endKey = compareDateKey(targetEndKey, startKey) < 0 ? startKey : targetEndKey;
	if (event.allDay) {
		return endKey === startKey ? undefined : endKey;
	}
	const startMinutes = toMinutes(event.startTime);
	const endMinutes = toMinutes(event.endTime, { allow24: true });
	if (startMinutes !== null && endMinutes !== null) {
		if (endMinutes === 0) {
			return formatDateKey(addDays(parseDateKey(endKey), 1));
		}
		if (startMinutes >= endMinutes && endMinutes !== MINUTES_IN_DAY) {
			const minEndKey = formatDateKey(addDays(parseDateKey(startKey), 1));
			return compareDateKey(endKey, minEndKey) < 0 ? minEndKey : endKey;
		}
	}
	return endKey === startKey ? undefined : endKey;
};

export const createResizeEffectHandlers = (
	resizing: EventSegment | null,
	getResizeHoverDateKey: () => string | null,
	getDateKeyFromPointer: (clientX: number, clientY: number) => string | null,
	setResizeHoverDateKey: (dateKey: string | null) => void,
	onSaveEvent: (
		next: EditableEventResponse,
		previous: EditableEventResponse,
	) => Promise<boolean | void> | boolean | void,
	setResizing: (segment: EventSegment | null) => void,
	isResizingRef: { current: boolean },
	targetWindow?: Window | null,
) => {
	if (!resizing) return null;
	const hostWindow = targetWindow ?? (typeof window !== 'undefined' ? window : null);
	let resetTimerId: number | null = null;

	const clearPendingTimer = () => {
		if (resetTimerId === null) return;
		hostWindow?.clearTimeout?.(resetTimerId);
		resetTimerId = null;
	};

	const resetResizeState = (deferClickClear: boolean) => {
		clearPendingTimer();
		setResizing(null);
		setResizeHoverDateKey(null);
		if (!deferClickClear || !hostWindow) {
			isResizingRef.current = false;
			return;
		}
		let firedSync = false;
		// Allow a following click to open the modal again after the resize completes.
		const timerId = hostWindow.setTimeout(() => {
			firedSync = true;
			resetTimerId = null;
			isResizingRef.current = false;
		}, 0);
		if (!firedSync) {
			resetTimerId = timerId;
		}
	};

	const handlePointerMove = (event: PointerEvent) => {
		const dateKey = getDateKeyFromPointer(event.clientX, event.clientY);
		if (dateKey) {
			setResizeHoverDateKey(dateKey);
		}
	};

	const handlePointerUp = () => {
		if (!canMoveEvent(resizing.event)) {
			resetResizeState(false);
			return;
		}
		const startKey =
			resizing.event.date ?? resizing.event.startDate ?? resizing.actualStart ?? resizing.start;
		const hoverKey = getResizeHoverDateKey() ?? resizing.actualEnd ?? resizing.end ?? startKey;
		const nextEndDate = resolveResizedEndDate(resizing.event, startKey, hoverKey);
		const currentEndDate = resizing.event.endDate ?? undefined;
		if (nextEndDate !== currentEndDate) {
			const nextEvent: CalendarEvent = {
				...resizing.event,
				endDate: nextEndDate,
			};
			const previous: EditableEventResponse = [resizing.event, resizing.location];
			const next: EditableEventResponse = [nextEvent, resizing.location];
			void onSaveEvent(next, previous);
		}
		resetResizeState(true);
	};

	const handleCancel = () => {
		resetResizeState(false);
	};

	return { handlePointerMove, handlePointerUp, handleCancel };
};

export const handleResizeStartFactory = (
	setResizing: (segment: EventSegment) => void,
	setResizeHoverDateKey: (dateKey: string) => void,
) => {
	return (segment: EventSegment) => {
		setResizing(segment);
		setResizeHoverDateKey(segment.actualEnd ?? segment.end);
	};
};

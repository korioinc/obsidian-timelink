import type { EditableEventResponse, EventSegment, TimeSelectionRange } from '../event/types';
import { deriveTimedPointerState } from '../time-grid/pointer-geometry';
import {
	buildDefaultResizeCommitEntries,
	deriveTimedResizeRange,
	deriveTimedResizeStartState,
	hasTimedEventScheduleChanged,
} from '../time-grid/timed-event-mutations';
import { createPointerGestureSession } from './window-pointer-events';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

type TimedChangeHandler = (
	next: EditableEventResponse,
	previous: EditableEventResponse,
) => Promise<boolean | void> | boolean | void;

type UseTimedGridResizeParams = {
	timeGridRef: { current: HTMLDivElement | null };
	dateKeys: string[];
	slotHeight: number;
	slotMinutes: number;
	isResizingRef: { current: boolean };
	onSaveEvent: TimedChangeHandler;
};

type UseTimedGridResizeResult = {
	timedResizing: EventSegment | null;
	timedResizeRange: TimeSelectionRange | null;
	handleTimedResizeStart: (segment: EventSegment, event: PointerEvent) => void;
};

export const useTimedGridResize = ({
	timeGridRef,
	dateKeys,
	slotHeight,
	slotMinutes,
	isResizingRef,
	onSaveEvent,
}: UseTimedGridResizeParams): UseTimedGridResizeResult => {
	const [timedResizing, setTimedResizing] = useState<EventSegment | null>(null);
	const [hoverDateKey, setHoverDateKey] = useState<string | null>(null);
	const [hoverMinutes, setHoverMinutes] = useState<number | null>(null);

	const resizeStateRef = useRef<{
		segment: EventSegment;
		hoverDateKey: string | null;
		hoverMinutes: number | null;
	} | null>(null);
	const disposeGestureRef = useRef<(() => void) | null>(null);
	const resetFlagTimerRef = useRef<{ timerId: number; targetWindow: Window } | null>(null);

	const dateKeysRef = useRef(dateKeys);
	const slotHeightRef = useRef(slotHeight);
	const slotMinutesRef = useRef(slotMinutes);
	const onSaveEventRef = useRef(onSaveEvent);
	const isResizingFlagRef = useRef(isResizingRef);

	dateKeysRef.current = dateKeys;
	slotHeightRef.current = slotHeight;
	slotMinutesRef.current = slotMinutes;
	onSaveEventRef.current = onSaveEvent;
	isResizingFlagRef.current = isResizingRef;

	const clearResetFlagTimer = useCallback(() => {
		const pending = resetFlagTimerRef.current;
		if (!pending) return;
		resetFlagTimerRef.current = null;
		pending.targetWindow.clearTimeout(pending.timerId);
	}, []);

	const clearResizeState = useCallback(() => {
		clearResetFlagTimer();
		const dispose = disposeGestureRef.current;
		disposeGestureRef.current = null;
		dispose?.();
		resizeStateRef.current = null;
		setTimedResizing(null);
		setHoverDateKey(null);
		setHoverMinutes(null);
	}, [clearResetFlagTimer]);

	useEffect(
		() => () => {
			clearResizeState();
			isResizingFlagRef.current.current = false;
		},
		[clearResizeState],
	);

	const handleTimedResizeStart = useCallback(
		(segment: EventSegment, event: PointerEvent) => {
			event.stopPropagation();
			if (event.isPrimary === false || event.button !== 0) return;
			event.preventDefault();

			clearResizeState();
			isResizingRef.current = true;
			const nextState = deriveTimedResizeStartState(segment);
			resizeStateRef.current = {
				segment,
				hoverDateKey: nextState.hoverDateKey,
				hoverMinutes: nextState.hoverMinutes,
			};
			setTimedResizing(segment);
			setHoverDateKey(nextState.hoverDateKey);
			setHoverMinutes(nextState.hoverMinutes);

			const target = event.currentTarget as HTMLElement | null;
			const targetWindow =
				target?.ownerDocument?.defaultView ??
				timeGridRef.current?.ownerDocument?.defaultView ??
				window;

			disposeGestureRef.current = createPointerGestureSession({
				target,
				pointerId: event.pointerId,
				targetWindow,
				onMove: (moveEvent) => {
					const gridElement = timeGridRef.current;
					if (!gridElement || !resizeStateRef.current) return;
					const next = deriveTimedPointerState({
						clientX: moveEvent.clientX,
						clientY: moveEvent.clientY,
						rect: gridElement.getBoundingClientRect(),
						dateKeys: dateKeysRef.current,
						slotHeight: slotHeightRef.current,
						slotMinutes: slotMinutesRef.current,
						clampToMaxStart: false,
					});
					if (!next) return;
					resizeStateRef.current.hoverDateKey = next.dateKey;
					resizeStateRef.current.hoverMinutes = next.minutes;
					setHoverDateKey(next.dateKey);
					setHoverMinutes(next.minutes);
				},
				onEnd: () => {
					const activeResize = resizeStateRef.current;
					clearResizeState();
					if (activeResize) {
						const entries = buildDefaultResizeCommitEntries(
							activeResize.segment,
							activeResize.hoverDateKey,
							activeResize.hoverMinutes,
							slotMinutesRef.current,
						);
						if (hasTimedEventScheduleChanged(entries.next[0], entries.previous[0])) {
							void onSaveEventRef.current(entries.next, entries.previous);
						}
					}
					let timerFiredSync = false;
					const timerId = targetWindow.setTimeout(() => {
						timerFiredSync = true;
						resetFlagTimerRef.current = null;
						isResizingRef.current = false;
					}, 0);
					if (!timerFiredSync) {
						resetFlagTimerRef.current = { timerId, targetWindow };
					}
				},
				onCancel: () => {
					clearResizeState();
					isResizingRef.current = false;
				},
			});
		},
		[clearResizeState, isResizingRef, timeGridRef],
	);

	const timedResizeRange = useMemo(
		() => deriveTimedResizeRange(timedResizing, hoverDateKey, hoverMinutes, slotMinutes),
		[timedResizing, hoverDateKey, hoverMinutes, slotMinutes],
	);

	return {
		timedResizing,
		timedResizeRange,
		handleTimedResizeStart,
	};
};

import { canMoveEvent } from '../event/event-sync';
import { DEFAULT_EVENT_COLOR } from '../event/model-utils';
import type {
	EditableEventResponse,
	EventSegment,
	TimeSelectionRange,
	TimedDragAnchor,
} from '../event/types';
import { deriveTimedPointerState } from '../time-grid/pointer-geometry';
import {
	buildTimedDragDropEvent,
	deriveTimedDragRange,
	deriveTimedDragStartState,
	hasTimedEventScheduleChanged,
	resolveTimedDragHoverState,
} from '../time-grid/timed-event-mutations';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

type TimedChangeHandler = (
	next: EditableEventResponse,
	previous: EditableEventResponse,
) => Promise<boolean | void> | boolean | void;

type UseTimedGridDragParams = {
	timeGridRef: { current: HTMLDivElement | null };
	dateKeys: string[];
	slotHeight: number;
	slotMinutes: number;
	defaultEventColor?: string;
	isResizingRef: { current: boolean };
	onMoveEvent: TimedChangeHandler;
	onDragPreview?: (event: DragEvent, segment: EventSegment) => void;
};

type UseTimedGridDragResult = {
	timedDragging: EventSegment | null;
	timedDragRange: TimeSelectionRange | null;
	timedDragColorValue: string;
	handleTimedDragStart: (
		event: DragEvent,
		segment: EventSegment,
		dragAnchor?: TimedDragAnchor,
	) => void;
	handleTimedDragEnd: () => void;
	handleTimedEventDragOver: (event: DragEvent) => void;
	handleTimedEventDrop: (event: DragEvent) => void;
};

export const useTimedGridDrag = ({
	timeGridRef,
	dateKeys,
	slotHeight,
	slotMinutes,
	defaultEventColor = DEFAULT_EVENT_COLOR,
	isResizingRef,
	onMoveEvent,
	onDragPreview,
}: UseTimedGridDragParams): UseTimedGridDragResult => {
	const [timedDragging, setTimedDragging] = useState<EventSegment | null>(null);
	const [timedDragAnchor, setTimedDragAnchor] = useState<TimedDragAnchor | null>(null);
	const [timedDragHoverDateKey, setTimedDragHoverDateKey] = useState<string | null>(null);
	const [timedDragHoverMinutes, setTimedDragHoverMinutes] = useState<number | null>(null);

	const dateKeysRef = useRef(dateKeys);
	const slotHeightRef = useRef(slotHeight);
	const slotMinutesRef = useRef(slotMinutes);
	const onMoveEventRef = useRef(onMoveEvent);
	const isResizingFlagRef = useRef(isResizingRef);

	dateKeysRef.current = dateKeys;
	slotHeightRef.current = slotHeight;
	slotMinutesRef.current = slotMinutes;
	onMoveEventRef.current = onMoveEvent;
	isResizingFlagRef.current = isResizingRef;

	const clearDragState = useCallback(() => {
		setTimedDragging(null);
		setTimedDragAnchor(null);
		setTimedDragHoverDateKey(null);
		setTimedDragHoverMinutes(null);
	}, []);

	useEffect(
		() => () => {
			clearDragState();
			isResizingFlagRef.current.current = false;
		},
		[clearDragState],
	);

	useEffect(() => {
		if (!timedDragging) return;
		const targetWindow =
			timeGridRef.current?.ownerDocument?.defaultView ??
			(typeof window !== 'undefined' ? window : null);
		if (!targetWindow) return;
		const handleGlobalDragFinish = () => {
			clearDragState();
			isResizingFlagRef.current.current = false;
		};
		targetWindow.addEventListener('dragend', handleGlobalDragFinish);
		targetWindow.addEventListener('drop', handleGlobalDragFinish);
		targetWindow.addEventListener('blur', handleGlobalDragFinish);
		return () => {
			targetWindow.removeEventListener('dragend', handleGlobalDragFinish);
			targetWindow.removeEventListener('drop', handleGlobalDragFinish);
			targetWindow.removeEventListener('blur', handleGlobalDragFinish);
		};
	}, [clearDragState, timeGridRef, timedDragging]);

	const handleTimedDragStart = useCallback(
		(event: DragEvent, segment: EventSegment, dragAnchor?: TimedDragAnchor) => {
			event.stopPropagation();
			if (!canMoveEvent(segment.event)) return;
			isResizingRef.current = true;
			event.dataTransfer?.setData('text/plain', segment.id);
			const nextState = deriveTimedDragStartState(segment, dragAnchor);
			setTimedDragging(segment);
			setTimedDragAnchor(dragAnchor ?? null);
			setTimedDragHoverDateKey(nextState.hoverDateKey);
			setTimedDragHoverMinutes(nextState.hoverMinutes);
			onDragPreview?.(event, segment);
		},
		[isResizingRef, onDragPreview],
	);

	const handleTimedDragEnd = useCallback(() => {
		clearDragState();
		isResizingRef.current = false;
	}, [clearDragState, isResizingRef]);

	const resolveDragPointer = useCallback(
		(event: DragEvent) => {
			const gridElement = (event.currentTarget as HTMLDivElement | null) ?? timeGridRef.current;
			if (!gridElement) return null;
			return deriveTimedPointerState({
				clientX: event.clientX,
				clientY: event.clientY,
				rect: gridElement.getBoundingClientRect(),
				dateKeys: dateKeysRef.current,
				slotHeight: slotHeightRef.current,
				slotMinutes: slotMinutesRef.current,
				clampToMaxStart: true,
			});
		},
		[timeGridRef],
	);

	const handleTimedEventDragOver = useCallback(
		(event: DragEvent) => {
			if (!timedDragging) return;
			event.preventDefault();
			const next = resolveDragPointer(event);
			if (!next) return;
			const hoverState = resolveTimedDragHoverState(
				timedDragging,
				next.dateKey,
				next.minutes,
				timedDragAnchor,
			);
			setTimedDragHoverDateKey(hoverState.dateKey);
			setTimedDragHoverMinutes(hoverState.minutes);
		},
		[resolveDragPointer, timedDragAnchor, timedDragging],
	);

	const handleTimedEventDrop = useCallback(
		(event: DragEvent) => {
			if (!timedDragging) return;
			event.preventDefault();
			const next = resolveDragPointer(event);
			const activeDrag = timedDragging;
			const activeAnchor = timedDragAnchor;
			clearDragState();
			isResizingRef.current = false;
			if (!next) return;
			const hoverState = resolveTimedDragHoverState(
				activeDrag,
				next.dateKey,
				next.minutes,
				activeAnchor,
			);
			const previous: EditableEventResponse = [activeDrag.event, activeDrag.location];
			const updatedEvent = buildTimedDragDropEvent(
				activeDrag,
				hoverState.dateKey,
				hoverState.minutes,
			);
			if (hasTimedEventScheduleChanged(updatedEvent, activeDrag.event)) {
				void onMoveEventRef.current([updatedEvent, activeDrag.location], previous);
			}
		},
		[clearDragState, isResizingRef, resolveDragPointer, timedDragAnchor, timedDragging],
	);

	const timedDragRange = useMemo(
		() => deriveTimedDragRange(timedDragging, timedDragHoverDateKey, timedDragHoverMinutes),
		[timedDragging, timedDragHoverDateKey, timedDragHoverMinutes],
	);
	const timedDragColorValue = timedDragging?.event.color ?? defaultEventColor;

	return {
		timedDragging,
		timedDragRange,
		timedDragColorValue,
		handleTimedDragStart,
		handleTimedDragEnd,
		handleTimedEventDragOver,
		handleTimedEventDrop,
	};
};

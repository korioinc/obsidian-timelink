import type { CreateEventState, TimeSelectionRange, TimeSelectionState } from '../event/types';
import {
	buildTimedCreateModalFromRange,
	deriveTimeSelectionStartState,
	deriveTimedPointerState,
	EMPTY_TIME_SELECTION,
	exceedsTouchTapSlop,
	normalizeTimeSelection,
	patchTimeSelectionHover,
	resolveTimeSelectionPointerInfo,
} from '../time-grid/pointer-geometry';
import {
	createPointerGestureSession,
	registerWindowPointerMoveAndUp,
} from './window-pointer-events';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

type UseTimeGridSelectionParams = {
	dateKeys: string[];
	slotHeight: number;
	stepMinutes: number;
	defaultTaskEvent?: boolean;
	isSelectionBlocked: boolean;
	setCreateModal: (next: CreateEventState) => void;
};

type UseTimeGridSelectionResult = {
	timeSelection: TimeSelectionState;
	timeSelectionRange: TimeSelectionRange | null;
	endSelection: () => void;
	handleTimeGridPointerDown: (event: PointerEvent) => void;
};

export const useTimeGridSelection = ({
	dateKeys,
	slotHeight,
	stepMinutes,
	defaultTaskEvent = false,
	isSelectionBlocked,
	setCreateModal,
}: UseTimeGridSelectionParams): UseTimeGridSelectionResult => {
	const [timeSelection, setTimeSelection] = useState<TimeSelectionState>(EMPTY_TIME_SELECTION);
	const selectionRef = useRef<TimeSelectionState>(EMPTY_TIME_SELECTION);
	const gridTargetRef = useRef<HTMLDivElement | null>(null);
	const disposeGestureRef = useRef<(() => void) | null>(null);

	const dateKeysRef = useRef(dateKeys);
	const slotHeightRef = useRef(slotHeight);
	const stepMinutesRef = useRef(stepMinutes);
	const defaultTaskEventRef = useRef(defaultTaskEvent);
	const isSelectionBlockedRef = useRef(isSelectionBlocked);
	const setCreateModalRef = useRef(setCreateModal);

	dateKeysRef.current = dateKeys;
	slotHeightRef.current = slotHeight;
	stepMinutesRef.current = stepMinutes;
	defaultTaskEventRef.current = defaultTaskEvent;
	isSelectionBlockedRef.current = isSelectionBlocked;
	setCreateModalRef.current = setCreateModal;

	const endSelection = useCallback(() => {
		const dispose = disposeGestureRef.current;
		disposeGestureRef.current = null;
		dispose?.();
		gridTargetRef.current = null;
		selectionRef.current = EMPTY_TIME_SELECTION;
		setTimeSelection(EMPTY_TIME_SELECTION);
	}, []);

	useEffect(() => endSelection, [endSelection]);

	const updateHoverFromPointer = useCallback(
		(clientX: number, clientY: number, target: HTMLDivElement) => {
			if (!selectionRef.current.isSelecting || !selectionRef.current.anchorDateKey) return;
			const next = deriveTimedPointerState({
				clientX,
				clientY,
				rect: target.getBoundingClientRect(),
				dateKeys: dateKeysRef.current,
				slotHeight: slotHeightRef.current,
				slotMinutes: stepMinutesRef.current,
			});
			if (!next) return;
			const updated = patchTimeSelectionHover(selectionRef.current, next.dateKey, next.minutes);
			selectionRef.current = updated;
			setTimeSelection(updated);
		},
		[],
	);

	const handleTimeGridPointerDown = useCallback(
		(event: PointerEvent) => {
			if (event.isPrimary === false || event.button !== 0 || isSelectionBlockedRef.current) return;
			const pointerInfo = resolveTimeSelectionPointerInfo({
				event,
				dateKeys: dateKeysRef.current,
				slotHeight: slotHeightRef.current,
				stepMinutes: stepMinutesRef.current,
			});
			if (!pointerInfo) return;

			endSelection();
			if (event.pointerType === 'touch') {
				const startX = event.clientX;
				const startY = event.clientY;
				const tapState = deriveTimeSelectionStartState(pointerInfo.dateKey, pointerInfo.minutes);
				let moved = false;
				disposeGestureRef.current = registerWindowPointerMoveAndUp(
					(moveEvent) => {
						if (exceedsTouchTapSlop(startX, startY, moveEvent.clientX, moveEvent.clientY)) {
							moved = true;
							endSelection();
						}
					},
					(upEvent) => {
						endSelection();
						if (
							moved ||
							isSelectionBlockedRef.current ||
							exceedsTouchTapSlop(startX, startY, upEvent.clientX, upEvent.clientY)
						) {
							return;
						}
						const range = normalizeTimeSelection(tapState, stepMinutesRef.current);
						if (range) {
							setCreateModalRef.current(
								buildTimedCreateModalFromRange(range, {
									taskEvent: defaultTaskEventRef.current,
								}),
							);
						}
					},
					{
						pointerId: event.pointerId,
						targetWindow: pointerInfo.target.ownerDocument?.defaultView ?? window,
						onCancel: endSelection,
					},
				);
				return;
			}

			gridTargetRef.current = pointerInfo.target;
			const startState = deriveTimeSelectionStartState(pointerInfo.dateKey, pointerInfo.minutes);
			selectionRef.current = startState;
			setTimeSelection(startState);

			disposeGestureRef.current = createPointerGestureSession({
				target: pointerInfo.target,
				pointerId: event.pointerId,
				onMove: (moveEvent) => {
					const target = gridTargetRef.current;
					if (!target) return;
					updateHoverFromPointer(moveEvent.clientX, moveEvent.clientY, target);
				},
				onEnd: () => {
					const activeSelection = selectionRef.current;
					const range = normalizeTimeSelection(activeSelection, stepMinutesRef.current);
					endSelection();
					if (range) {
						setCreateModalRef.current(
							buildTimedCreateModalFromRange(range, {
								taskEvent: defaultTaskEventRef.current,
							}),
						);
					}
				},
				onCancel: endSelection,
			});
		},
		[endSelection, updateHoverFromPointer],
	);

	const timeSelectionRange = useMemo(
		() => (timeSelection.isSelecting ? normalizeTimeSelection(timeSelection, stepMinutes) : null),
		[stepMinutes, timeSelection],
	);

	return {
		timeSelection,
		timeSelectionRange,
		endSelection,
		handleTimeGridPointerDown,
	};
};

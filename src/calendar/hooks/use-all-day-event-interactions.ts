import { canMoveEvent } from '../../shared/event/event-sync';
import type { EditableEventResponse } from '../../shared/event/types';
import {
	createPointerGestureSession,
	registerWindowPointerMoveAndUp,
} from '../../shared/hooks/window-pointer-events';
import { deriveDragAndResizeState } from '../services/interaction/derivers';
import {
	beginDragFromPopoverFactory,
	createDragCaptureHandlers,
	createDragImage,
	handleDragEndFactory,
	handleDragStartFactory,
	handleDropFactory,
} from '../services/interaction/drag';
import {
	createResizeEffectHandlers,
	handleResizeStartFactory,
} from '../services/interaction/resize';
import type { EventSegment } from '../types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

type AllDayEventChangeHandler = (
	next: EditableEventResponse,
	previous: EditableEventResponse,
) => Promise<boolean | void> | boolean | void;

type UseAllDayEventInteractionsParams = {
	getDateKeyFromPointer: (clientX: number, clientY: number) => string | null;
	indexByDateKey: Map<string, number>;
	onMoveEvent: AllDayEventChangeHandler;
	onSaveEvent: AllDayEventChangeHandler;
	isResizingRef: { current: boolean };
	popoverDragRef: { current: boolean };
	gridRef?: { current: HTMLDivElement | null };
};

type UseAllDayEventInteractionsResult = {
	dragging: EventSegment | null;
	allDayResizing: EventSegment | null;
	dragRange: { start: string; end: string } | null;
	resizeRange: { start: string; end: string } | null;
	dragHoverIndex: number | null;
	handleDragStart: (event: DragEvent, segment: EventSegment) => void;
	handleDragEnd: () => void;
	handleResizeBarStart: (
		segment: EventSegment,
		pointerId?: number,
		target?: HTMLElement | null,
	) => void;
	beginDragFromPopover: (event: DragEvent, segment: EventSegment, sourceDateKey?: string) => void;
	handleDragOverCapture: (event: DragEvent) => void;
	handleDragEnterCapture: (event: DragEvent) => void;
	handleDropCapture: (event: DragEvent) => void;
};

export const useAllDayEventInteractions = ({
	getDateKeyFromPointer,
	indexByDateKey,
	onMoveEvent,
	onSaveEvent,
	isResizingRef,
	popoverDragRef,
	gridRef,
}: UseAllDayEventInteractionsParams): UseAllDayEventInteractionsResult => {
	const [dragging, setDragging] = useState<EventSegment | null>(null);
	const [dragHoverDateKey, setDragHoverDateKey] = useState<string | null>(null);
	const [allDayResizing, setAllDayResizing] = useState<EventSegment | null>(null);
	const [allDayResizeHoverDateKey, setAllDayResizeHoverDateKey] = useState<string | null>(null);
	const allDayResizeHoverDateKeyRef = useRef<string | null>(null);
	const didDropRef = useRef(false);
	const dragAnchorOffsetDaysRef = useRef(0);
	const disposeResizeGestureRef = useRef<(() => void) | null>(null);
	const getDateKeyFromPointerRef = useRef(getDateKeyFromPointer);
	const onSaveEventRef = useRef(onSaveEvent);

	getDateKeyFromPointerRef.current = getDateKeyFromPointer;
	onSaveEventRef.current = onSaveEvent;

	const updateAllDayResizeHoverDateKey = useCallback((next: string | null) => {
		allDayResizeHoverDateKeyRef.current = next;
		setAllDayResizeHoverDateKey(next);
	}, []);

	const { dragRange, resizeRange, dragHoverIndex } = useMemo(
		() =>
			deriveDragAndResizeState(
				dragging,
				dragHoverDateKey,
				allDayResizing,
				allDayResizeHoverDateKey,
				indexByDateKey,
			),
		[dragging, dragHoverDateKey, allDayResizing, allDayResizeHoverDateKey, indexByDateKey],
	);

	const draggingRef = useRef(dragging);
	draggingRef.current = dragging;
	const getDragging = useCallback(() => draggingRef.current, []);

	const {
		handleDragEnd,
		handleDragStart,
		handleResizeStart,
		beginDragFromPopover,
		handleDragOverCapture,
		handleDragEnterCapture,
		handleDropCapture,
	} = useMemo(() => {
		const nextHandleDrop = handleDropFactory(
			getDragging,
			setDragging,
			setDragHoverDateKey,
			onMoveEvent,
			didDropRef,
			popoverDragRef,
		);
		const nextHandleDragEnd = handleDragEndFactory(
			setDragging,
			setDragHoverDateKey,
			didDropRef,
			popoverDragRef,
		);
		const nextHandleDragStart = handleDragStartFactory(
			setDragging,
			setDragHoverDateKey,
			didDropRef,
			getDateKeyFromPointer,
			dragAnchorOffsetDaysRef,
		);
		const nextHandleResizeStart = handleResizeStartFactory(
			setAllDayResizing,
			updateAllDayResizeHoverDateKey,
		);
		const nextBeginDragFromPopover = beginDragFromPopoverFactory(
			setDragging,
			setDragHoverDateKey,
			didDropRef,
			popoverDragRef,
			createDragImage,
			dragAnchorOffsetDaysRef,
		);
		const dragCaptureHandlers = createDragCaptureHandlers(
			getDragging,
			getDateKeyFromPointer,
			setDragHoverDateKey,
			nextHandleDrop,
			dragAnchorOffsetDaysRef,
		);
		return {
			handleDragEnd: nextHandleDragEnd,
			handleDragStart: nextHandleDragStart,
			handleResizeStart: nextHandleResizeStart,
			beginDragFromPopover: nextBeginDragFromPopover,
			...dragCaptureHandlers,
		};
	}, [
		getDateKeyFromPointer,
		getDragging,
		onMoveEvent,
		popoverDragRef,
		updateAllDayResizeHoverDateKey,
	]);

	const disposeResizeGesture = useCallback(() => {
		const dispose = disposeResizeGestureRef.current;
		disposeResizeGestureRef.current = null;
		dispose?.();
	}, []);

	const handleResizeBarStart = useCallback(
		(segment: EventSegment, pointerId?: number, target?: HTMLElement | null) => {
			if (!canMoveEvent(segment.event)) return;
			disposeResizeGesture();
			isResizingRef.current = true;
			handleResizeStart(segment);

			const targetWindow =
				target?.ownerDocument?.defaultView ??
				gridRef?.current?.ownerDocument?.defaultView ??
				window;
			const handlers = createResizeEffectHandlers(
				segment,
				() => allDayResizeHoverDateKeyRef.current,
				(clientX, clientY) => getDateKeyFromPointerRef.current(clientX, clientY),
				updateAllDayResizeHoverDateKey,
				(next, previous) => onSaveEventRef.current(next, previous),
				setAllDayResizing,
				isResizingRef,
				targetWindow,
			);
			if (!handlers) return;

			const handleEnd = () => {
				disposeResizeGestureRef.current = null;
				handlers.handlePointerUp();
			};
			const handleCancel = () => {
				disposeResizeGestureRef.current = null;
				handlers.handleCancel();
			};

			disposeResizeGestureRef.current =
				typeof pointerId === 'number'
					? createPointerGestureSession({
							target,
							pointerId,
							targetWindow,
							onMove: handlers.handlePointerMove,
							onEnd: handleEnd,
							onCancel: handleCancel,
						})
					: registerWindowPointerMoveAndUp(handlers.handlePointerMove, handleEnd, {
							onCancel: handleCancel,
							targetWindow,
						});
		},
		[
			disposeResizeGesture,
			gridRef,
			handleResizeStart,
			isResizingRef,
			updateAllDayResizeHoverDateKey,
		],
	);

	useEffect(() => {
		return () => {
			disposeResizeGesture();
			isResizingRef.current = false;
		};
	}, [disposeResizeGesture, isResizingRef]);

	return {
		dragging,
		allDayResizing,
		dragRange,
		resizeRange,
		dragHoverIndex,
		handleDragStart,
		handleDragEnd,
		handleResizeBarStart,
		beginDragFromPopover,
		handleDragOverCapture,
		handleDragEnterCapture,
		handleDropCapture,
	};
};

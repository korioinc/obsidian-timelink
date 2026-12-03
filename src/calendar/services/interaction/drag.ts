import { canMoveEvent } from '../../../shared/event/event-sync';
import {
	DEFAULT_EVENT_COLOR,
	addDays,
	diffInDays,
	formatDateKey,
	normalizeEventColor,
	parseDateKey,
	resolveEffectiveTimedEventRange,
} from '../../../shared/event/model-utils';
import type { CalendarEvent, EditableEventResponse } from '../../../shared/event/types';
import type { EventSegment } from '../../types';

const clampEventDate = (event: CalendarEvent, offsetDays: number): CalendarEvent => {
	if (!event.date) return event;
	const start = parseDateKey(event.date);
	const nextStart = addDays(start, offsetDays);
	let nextEndDate: string | undefined;
	if (event.endDate) {
		const end = parseDateKey(event.endDate);
		const nextEnd = addDays(end, offsetDays);
		nextEndDate = formatDateKey(nextEnd);
	}
	return {
		...event,
		date: formatDateKey(nextStart),
		endDate: nextEndDate,
	};
};

const DRAG_PREVIEW_OFFSET_X = 12;
const DRAG_PREVIEW_OFFSET_Y = 12;
const UNTITLED_DRAG_PREVIEW_LABEL = 'Untitled event';

type DragAnchorOffsetDaysRef = { current: number };

const resolveAnchoredDateKey = (pointerDateKey: string, anchorOffsetDays: number): string =>
	anchorOffsetDays === 0
		? pointerDateKey
		: formatDateKey(addDays(parseDateKey(pointerDateKey), -anchorOffsetDays));

const getDragPreviewLabel = (segment: EventSegment): string => {
	const startTime = segment.event.startTime?.trim() ?? '';
	const title = segment.event.title.trim();
	const label = [startTime, title].filter(Boolean).join(' ').trim();
	return label.length > 0 ? label : UNTITLED_DRAG_PREVIEW_LABEL;
};

const createDragPreviewElement = (target: HTMLElement, segment: EventSegment): HTMLElement => {
	const preview = target.ownerDocument.createElement('div');
	preview.classList.add('timelink-drag-preview', 'timelink-drag-preview-label');
	if (segment.event.completed) {
		preview.classList.add('timelink-drag-preview-completed');
	}
	preview.textContent = getDragPreviewLabel(segment);
	preview.setCssProps({
		'--timelink-drag-preview-color':
			normalizeEventColor(segment.event.color) ?? DEFAULT_EVENT_COLOR,
	});
	return preview;
};

const resolveDraggableSegmentRange = (segment: EventSegment) => {
	const baseDate =
		segment.event.date ?? segment.event.startDate ?? segment.actualStart ?? segment.start;
	const effectiveRange = resolveEffectiveTimedEventRange({
		...segment.event,
		date: baseDate,
	});
	if (effectiveRange) {
		return {
			start: effectiveRange.startKey,
			end: effectiveRange.endKey,
			endDate:
				effectiveRange.endKey === effectiveRange.startKey ? undefined : effectiveRange.endKey,
		};
	}
	const baseEndDate = segment.event.endDate ?? null;
	const fallbackEnd = segment.actualEnd ?? segment.end;
	const resolvedEnd = baseEndDate ?? (segment.span > 1 ? fallbackEnd : baseDate);
	return {
		start: baseDate,
		end: resolvedEnd,
		endDate: baseEndDate ?? (resolvedEnd !== baseDate ? resolvedEnd : undefined),
	};
};

export const createDragImage = (event: DragEvent, segment: EventSegment) => {
	if (!event.dataTransfer) return;
	event.dataTransfer.effectAllowed = 'move';
	event.dataTransfer.setData('text/plain', segment.id);
	const target = event.currentTarget as HTMLElement | null;
	if (!target?.ownerDocument?.body) return;
	const preview = createDragPreviewElement(target, segment);
	target.ownerDocument.body.appendChild(preview);
	event.dataTransfer.setDragImage(preview, DRAG_PREVIEW_OFFSET_X, DRAG_PREVIEW_OFFSET_Y);
	const ownerWindow = target.ownerDocument.defaultView ?? window;
	ownerWindow.setTimeout(() => preview.remove(), 0);
};

const initializeSegmentDrag = (
	segment: EventSegment,
	anchorDateKey: string | null,
	setDragging: (segment: EventSegment) => void,
	setDragHoverDateKey: (dateKey: string) => void,
	didDropRef: { current: boolean },
	dragAnchorOffsetDaysRef: DragAnchorOffsetDaysRef,
) => {
	const range = resolveDraggableSegmentRange(segment);
	setDragging({
		...segment,
		start: range.start,
		end: range.end,
		event: {
			...segment.event,
			date: range.start,
			endDate: range.endDate,
		},
	});
	const resolvedAnchor = anchorDateKey ?? range.start;
	dragAnchorOffsetDaysRef.current = diffInDays(
		parseDateKey(range.start),
		parseDateKey(resolvedAnchor),
	);
	setDragHoverDateKey(range.start);
	didDropRef.current = false;
};

export const handleDragStartFactory = (
	setDragging: (segment: EventSegment) => void,
	setDragHoverDateKey: (dateKey: string) => void,
	didDropRef: { current: boolean },
	getDateKeyFromPointer: (x: number, y: number) => string | null,
	dragAnchorOffsetDaysRef: DragAnchorOffsetDaysRef = { current: 0 },
) => {
	return (event: DragEvent, segment: EventSegment) => {
		const pointerDateKey = getDateKeyFromPointer(event.clientX, event.clientY);
		initializeSegmentDrag(
			segment,
			pointerDateKey,
			setDragging,
			setDragHoverDateKey,
			didDropRef,
			dragAnchorOffsetDaysRef,
		);
		createDragImage(event, segment);
	};
};

export const handleDragEndFactory = (
	setDragging: (segment: EventSegment | null) => void,
	setDragHoverDateKey: (dateKey: string | null) => void,
	didDropRef: { current: boolean },
	popoverDragRef: { current: boolean },
) => {
	return () => {
		didDropRef.current = false;
		setDragging(null);
		setDragHoverDateKey(null);
		popoverDragRef.current = false;
	};
};

export const beginDragFromPopoverFactory = (
	setDragging: (segment: EventSegment) => void,
	setDragHoverDateKey: (dateKey: string) => void,
	didDropRef: { current: boolean },
	popoverDragRef: { current: boolean },
	createDragImageFn: (event: DragEvent, segment: EventSegment) => void,
	dragAnchorOffsetDaysRef: DragAnchorOffsetDaysRef = { current: 0 },
) => {
	return (event: DragEvent, segment: EventSegment, sourceDateKey?: string) => {
		initializeSegmentDrag(
			segment,
			sourceDateKey ?? null,
			setDragging,
			setDragHoverDateKey,
			didDropRef,
			dragAnchorOffsetDaysRef,
		);
		popoverDragRef.current = true;
		createDragImageFn(event, segment);
	};
};

export const handleDropFactory = (
	getDragging: () => EventSegment | null,
	setDragging: (segment: EventSegment | null) => void,
	setDragHoverDateKey: (dateKey: string | null) => void,
	onMoveEvent: (
		next: EditableEventResponse,
		previous: EditableEventResponse,
	) => Promise<boolean | void> | boolean | void,
	didDropRef: { current: boolean },
	popoverDragRef?: { current: boolean },
) => {
	return (dateKey: string) => {
		if (didDropRef.current) return;
		const dragging = getDragging();
		if (!dragging) return;
		didDropRef.current = true;
		if (popoverDragRef) {
			popoverDragRef.current = false;
		}
		if (!canMoveEvent(dragging.event)) {
			setDragging(null);
			setDragHoverDateKey(null);
			return;
		}
		const oldDate = parseDateKey(dragging.start);
		const nextDate = parseDateKey(dateKey);
		const offset = diffInDays(oldDate, nextDate);
		setDragging(null);
		setDragHoverDateKey(null);
		if (offset === 0) return;
		const original: EditableEventResponse = [dragging.event, dragging.location];
		const next = clampEventDate(dragging.event, offset);
		const updated: EditableEventResponse = [next, dragging.location];
		void onMoveEvent(updated, original);
	};
};

export const createDragCaptureHandlers = (
	getDragging: () => EventSegment | null,
	getDateKeyFromPointer: (x: number, y: number) => string | null,
	setDragHoverDateKey: (dateKey: string) => void,
	handleDrop: (dateKey: string) => void,
	dragAnchorOffsetDaysRef: DragAnchorOffsetDaysRef = { current: 0 },
) => {
	const handleHoverCapture = (event: DragEvent) => {
		const dragging = getDragging();
		if (!dragging) return;
		event.preventDefault();
		const dateKey = getDateKeyFromPointer(event.clientX, event.clientY);
		if (dateKey) {
			setDragHoverDateKey(resolveAnchoredDateKey(dateKey, dragAnchorOffsetDaysRef.current));
		}
	};

	const handleDropCapture = (event: DragEvent) => {
		const dragging = getDragging();
		if (!dragging) return;
		event.preventDefault();
		event.stopPropagation();
		const dateKey = getDateKeyFromPointer(event.clientX, event.clientY);
		if (dateKey) {
			handleDrop(resolveAnchoredDateKey(dateKey, dragAnchorOffsetDaysRef.current));
		}
	};

	return {
		handleDragOverCapture: handleHoverCapture,
		handleDragEnterCapture: handleHoverCapture,
		handleDropCapture,
	};
};

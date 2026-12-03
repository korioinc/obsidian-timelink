import {
	DEFAULT_EVENT_COLOR,
	formatDateKey,
	isSameDay,
	normalizeEventColor,
} from '../event/model-utils';
import type {
	EventSegment,
	TimeSelectionRange,
	TimedDragAnchor,
	TimedEventPlacement,
} from '../event/types';
import { TimeGridOverlayLayers } from './TimeGridOverlayLayers';
import { renderTimedEventCardNode, type TimedEventCardLayout } from './TimedEventCard';
import { TimedGridFrame } from './TimedGridFrame';
import { resolveGridOverlayState } from './overlay-model';
import { buildTimedDragAnchor, buildTimedEventRenderEntries } from './timed-event-render-model';
import type { ComponentChildren } from 'preact';

export type SingleColumnTimedViewProps = {
	date: Date;
	now?: Date;
	timedEvents: TimedEventPlacement[];
	nowTop: number;
	showNowIndicator: boolean;
	onEventClick: (segment: EventSegment) => void;
	onToggleCompleted: (segment: EventSegment) => void;
	SLOT_HEIGHT: number;
	SLOT_MINUTES: number;
	timeGridHeight: string;
	selectionRange: TimeSelectionRange | null;
	onTimeGridPointerDown: (event: PointerEvent) => void;
	onTimedResizeStart: (segment: EventSegment, event: PointerEvent) => void;
	timedResizingId?: string | null;
	timedDraggingId?: string | null;
	onTimedEventDragStart: (
		event: DragEvent,
		segment: EventSegment,
		dragAnchor?: TimedDragAnchor,
	) => void;
	onTimedEventDragEnd: () => void;
	onTimedEventDragOver: (event: DragEvent) => void;
	onTimedEventDrop: (event: DragEvent) => void;
	timeGridRef: { current: HTMLDivElement | null };
	timedResizeRange: TimeSelectionRange | null;
	timedDragRange: TimeSelectionRange | null;
	timedDragColor?: string;
};

type SingleColumnTimedGridAxisModel = {
	slotHeight: number;
	slotMinutes: number;
};

type SingleColumnTimedGridProps = SingleColumnTimedViewProps & {
	cardLayout?: TimedEventCardLayout;
	outerClassName: string;
	axisClassName: string;
	gridClassName: string;
	renderAxisLabels: (model: SingleColumnTimedGridAxisModel) => ComponentChildren;
	renderBackground: (model: SingleColumnTimedGridAxisModel) => ComponentChildren;
};

export const SingleColumnTimedGrid = ({
	date,
	now,
	timedEvents,
	nowTop,
	showNowIndicator,
	onEventClick,
	onToggleCompleted,
	SLOT_HEIGHT,
	SLOT_MINUTES,
	timeGridHeight,
	selectionRange,
	onTimeGridPointerDown,
	onTimedResizeStart,
	timedResizingId,
	timedDraggingId,
	onTimedEventDragStart,
	onTimedEventDragEnd,
	onTimedEventDragOver,
	onTimedEventDrop,
	timeGridRef,
	timedResizeRange,
	timedDragRange,
	timedDragColor,
	cardLayout,
	outerClassName,
	axisClassName,
	gridClassName,
	renderAxisLabels,
	renderBackground,
}: SingleColumnTimedGridProps) => {
	const dateKey = formatDateKey(date);
	const today = isSameDay(date, now ?? new Date());
	const { selectionSegments, timedDragSegments, showTimedDrag } = resolveGridOverlayState({
		dateKeys: [dateKey],
		selectionRange,
		timedDragRange,
	});
	const dragColor = normalizeEventColor(timedDragColor) ?? DEFAULT_EVENT_COLOR;
	const timedEventEntries = buildTimedEventRenderEntries({
		timedEvents,
		dateKeys: [dateKey],
		columnCount: 1,
		slotMinutes: SLOT_MINUTES,
		slotHeight: SLOT_HEIGHT,
		timedResizingId,
		timedDraggingId,
		timedResizeRange,
		timedDragRange,
		showTimedDrag,
	});
	const timedEventNodes = timedEventEntries.map((entry) =>
		renderTimedEventCardNode({
			entry,
			onEventClick,
			onToggleCompleted,
			onTimedResizeStart,
			onTimedEventDragStart,
			onTimedEventDragEnd,
			dragAnchor: buildTimedDragAnchor(dateKey, entry.placement),
			cardLayout,
		}),
	);

	const axisModel: SingleColumnTimedGridAxisModel = {
		slotHeight: SLOT_HEIGHT,
		slotMinutes: SLOT_MINUTES,
	};

	return (
		<TimedGridFrame
			outerClassName={outerClassName}
			axisClassName={axisClassName}
			gridClassName={gridClassName}
			timeGridHeight={timeGridHeight}
			showNowIndicator={showNowIndicator}
			nowTop={nowTop}
			timeGridRef={timeGridRef}
			onTimeGridPointerDown={onTimeGridPointerDown}
			onTimedEventDragOver={onTimedEventDragOver}
			onTimedEventDrop={onTimedEventDrop}
			renderAxisLabels={() => renderAxisLabels(axisModel)}
		>
			{renderBackground(axisModel)}
			<TimeGridOverlayLayers
				selectionSegments={selectionSegments}
				timedDragSegments={timedDragSegments}
				columnCount={1}
				slotMinutes={SLOT_MINUTES}
				slotHeight={SLOT_HEIGHT}
				dragColor={dragColor}
				showNowIndicator={showNowIndicator}
				nowTop={nowTop}
				nowIndicatorLeft="calc(0% + 0px)"
				nowIndicatorWidth="calc(100% - 0px)"
			/>
			<div
				data-date-key={dateKey}
				className="relative flex-1 bg-transparent"
				style={{
					height: timeGridHeight,
					backgroundColor: today
						? 'color-mix(in srgb, var(--interactive-accent) 4%, transparent)'
						: undefined,
				}}
			/>
			{timedEventNodes}
		</TimedGridFrame>
	);
};

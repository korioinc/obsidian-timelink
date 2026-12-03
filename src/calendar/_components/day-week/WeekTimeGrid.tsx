import {
	DEFAULT_EVENT_COLOR,
	formatDateKey,
	isSameDay,
	normalizeEventColor,
} from '../../../shared/event/model-utils';
import { TimeGridOverlayLayers } from '../../../shared/time-grid/TimeGridOverlayLayers';
import { renderTimedEventCardNode } from '../../../shared/time-grid/TimedEventCard';
import { TimedGridFrame } from '../../../shared/time-grid/TimedGridFrame';
import { resolveGridOverlayState } from '../../../shared/time-grid/overlay-model';
import {
	buildTimedDragAnchor,
	buildTimedEventRenderEntries,
} from '../../../shared/time-grid/timed-event-render-model';
import type { WeekTimeGridProps } from '../../types';
import { DayColumnCell } from './DayColumnCell';
import {
	CALENDAR_TIMED_GRID_AXIS_CLASS_NAME,
	CALENDAR_TIMED_GRID_GRID_CLASS_NAME,
	CALENDAR_TIMED_GRID_OUTER_CLASS_NAME,
	renderCalendarTimedGridAxisLabels,
	renderCalendarTimedGridBackground,
} from './timed-grid-preset';

export const WeekTimeGrid = ({
	weekCells,
	now,
	timedEvents,
	nowTop,
	todayIndex,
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
}: WeekTimeGridProps) => {
	const referenceNow = now ?? new Date();
	const todayColumnWidth = 100 / 7;
	const dateKeys = weekCells.map((cell) => formatDateKey(cell.date));
	const { selectionSegments, timedDragSegments, showTimedDrag } = resolveGridOverlayState({
		dateKeys,
		selectionRange,
		timedDragRange,
	});
	const dragColor = normalizeEventColor(timedDragColor) ?? DEFAULT_EVENT_COLOR;
	const timedEventEntries = buildTimedEventRenderEntries({
		timedEvents,
		dateKeys,
		columnCount: 7,
		slotMinutes: SLOT_MINUTES,
		slotHeight: SLOT_HEIGHT,
		timedResizingId,
		timedDraggingId,
		timedResizeRange,
		timedDragRange,
		showTimedDrag,
	});

	return (
		<TimedGridFrame
			outerClassName={CALENDAR_TIMED_GRID_OUTER_CLASS_NAME}
			axisClassName={CALENDAR_TIMED_GRID_AXIS_CLASS_NAME}
			gridClassName={CALENDAR_TIMED_GRID_GRID_CLASS_NAME}
			timeGridHeight={timeGridHeight}
			showNowIndicator={showNowIndicator}
			nowTop={nowTop}
			timeGridRef={timeGridRef}
			onTimeGridPointerDown={onTimeGridPointerDown}
			onTimedEventDragOver={onTimedEventDragOver}
			onTimedEventDrop={onTimedEventDrop}
			renderAxisLabels={() => renderCalendarTimedGridAxisLabels(SLOT_HEIGHT)}
		>
			{renderCalendarTimedGridBackground(7, SLOT_HEIGHT)}
			<TimeGridOverlayLayers
				selectionSegments={selectionSegments}
				timedDragSegments={timedDragSegments}
				columnCount={7}
				slotMinutes={SLOT_MINUTES}
				slotHeight={SLOT_HEIGHT}
				dragColor={dragColor}
				showNowIndicator={showNowIndicator}
				nowTop={nowTop}
				nowIndicatorLeft={`calc(${todayColumnWidth * todayIndex}% + 0px)`}
				nowIndicatorWidth={`calc(${todayColumnWidth}% - 0px)`}
			/>
			{weekCells.map((cell) => {
				const today = isSameDay(cell.date, referenceNow);
				const dateKey = formatDateKey(cell.date);
				return (
					<DayColumnCell
						key={`time-col-${dateKey}`}
						dateKey={dateKey}
						isToday={today}
						isPressed={false}
						className="relative flex-1"
						style={{ height: timeGridHeight }}
					/>
				);
			})}
			{timedEventEntries.map((entry) =>
				renderTimedEventCardNode({
					entry,
					onEventClick,
					onToggleCompleted,
					onTimedResizeStart,
					onTimedEventDragStart,
					onTimedEventDragEnd,
					dragAnchor: buildTimedDragAnchor(entry.model.dateKey, entry.placement),
				}),
			)}
		</TimedGridFrame>
	);
};

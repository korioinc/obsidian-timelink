import { DayWeekAllDaySection } from '../_components/day-week/DayWeekAllDaySection';
import { DayWeekHeader } from '../_components/day-week/DayWeekHeader';
import { WeekTimeGrid } from '../_components/day-week/WeekTimeGrid';
import { DayTimeGrid } from '../_components/day-week/timed-grid-preset';
import { SLOT_MINUTES } from '../constants';
import { SLOT_HEIGHT, useDayWeekCalendarController } from '../hooks/use-day-week-controller';
import type { CalendarViewProps, DayWeekMode } from '../types';

type DayWeekCalendarProps = CalendarViewProps & { mode: DayWeekMode };

export const DayWeekCalendar = (props: DayWeekCalendarProps) => {
	const { mode } = props;
	const controller = useDayWeekCalendarController(props);
	const isWeek = mode === 'week';

	return (
		<div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
			<div
				className={`relative min-h-0 flex-1 [scrollbar-width:none] ${
					isWeek ? 'overflow-x-auto' : 'overflow-x-hidden'
				} overflow-y-auto outline outline-1 outline-offset-[-1px] outline-[color:var(--background-modifier-border)] [-ms-overflow-style:none] [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-0 [&::-webkit-scrollbar-thumb]:bg-transparent [&::-webkit-scrollbar-track]:bg-transparent`}
			>
				<div className={isWeek ? 'min-w-[640px] sm:min-w-0' : undefined}>
					<div className="sticky top-0 z-30 border-b border-[var(--background-modifier-border)] bg-[var(--background-primary)]">
						<DayWeekHeader cells={controller.grid} now={controller.now} />
						<DayWeekAllDaySection
							cells={controller.gridByIndex}
							eventSegments={controller.eventSegments}
							now={controller.now}
							showTodayBorder={isWeek}
							anchorDateKey={controller.selection.anchorDateKey}
							isSelecting={controller.selection.isSelecting}
							draggingId={controller.dragging?.id ?? null}
							onDateClick={controller.handleDateClick}
							onSelectionStart={controller.beginSelection}
							onSelectionHover={controller.updateSelection}
							onDragStart={controller.handleDragStart}
							onDragEnd={controller.handleDragEnd}
							onEventClick={controller.handleEventClick}
							onResizeStart={controller.handleResizeBarStart}
							onToggleCompleted={controller.handleToggleCompleted}
							dragRange={controller.dragRange}
							resizeRange={controller.resizeRange}
							dragHoverIndex={controller.dragHoverIndex}
							indexByDateKey={controller.indexByDateKey}
							draggingColor={controller.dragging?.event.color}
							resizingColor={controller.allDayResizing?.event.color}
							selectionSpan={controller.selectionSpan}
							onDragOverCapture={controller.handleDragOverCapture}
							onDragEnterCapture={controller.handleDragEnterCapture}
							onDropCapture={controller.handleDropCapture}
							gridRef={controller.gridRef}
						/>
					</div>
					{mode === 'day' ? (
						<DayTimeGrid
							date={controller.firstCell.date}
							now={controller.now}
							timedEvents={controller.timedEvents}
							nowTop={controller.nowTop}
							showNowIndicator={controller.showNowIndicator}
							onEventClick={controller.handleEventClick}
							onToggleCompleted={controller.handleToggleCompleted}
							SLOT_HEIGHT={SLOT_HEIGHT}
							SLOT_MINUTES={SLOT_MINUTES}
							timeGridHeight={controller.timeGridHeight}
							selectionRange={controller.timeSelectionRange}
							onTimeGridPointerDown={controller.handleTimeGridPointerDown}
							onTimedResizeStart={controller.handleTimedResizeStart}
							timedResizingId={controller.timedResizing?.id ?? null}
							timedDraggingId={controller.timedDragging?.id ?? null}
							onTimedEventDragStart={controller.handleTimedDragStart}
							onTimedEventDragEnd={controller.handleTimedDragEnd}
							onTimedEventDragOver={controller.handleTimedEventDragOver}
							onTimedEventDrop={controller.handleTimedEventDrop}
							timeGridRef={controller.timeGridRef}
							timedResizeRange={controller.timedResizeRange}
							timedDragRange={controller.timedDragRange}
							timedDragColor={controller.timedDragColorValue}
						/>
					) : (
						<WeekTimeGrid
							weekCells={controller.grid}
							now={controller.now}
							timedEvents={controller.timedEvents}
							todayIndex={controller.todayIndex}
							nowTop={controller.nowTop}
							showNowIndicator={controller.showNowIndicator}
							onEventClick={controller.handleEventClick}
							onToggleCompleted={controller.handleToggleCompleted}
							SLOT_HEIGHT={SLOT_HEIGHT}
							SLOT_MINUTES={SLOT_MINUTES}
							timeGridHeight={controller.timeGridHeight}
							selectionRange={controller.timeSelectionRange}
							onTimeGridPointerDown={controller.handleTimeGridPointerDown}
							onTimedResizeStart={controller.handleTimedResizeStart}
							timedResizingId={controller.timedResizing?.id ?? null}
							timedDraggingId={controller.timedDragging?.id ?? null}
							onTimedEventDragStart={controller.handleTimedDragStart}
							onTimedEventDragEnd={controller.handleTimedDragEnd}
							onTimedEventDragOver={controller.handleTimedEventDragOver}
							onTimedEventDrop={controller.handleTimedEventDrop}
							timeGridRef={controller.timeGridRef}
							timedResizeRange={controller.timedResizeRange}
							timedDragRange={controller.timedDragRange}
							timedDragColor={controller.timedDragColorValue}
						/>
					)}
				</div>
			</div>
		</div>
	);
};

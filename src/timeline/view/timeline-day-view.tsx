import { DEFAULT_EVENT_COLOR, MINUTES_IN_DAY } from '../../shared/event/model-utils';
import type { CreateEventState, EventModalState } from '../../shared/event/types';
import { useEventInteractionHandlers } from '../../shared/hooks/use-event-interaction-handlers';
import { useMinuteTicker } from '../../shared/hooks/use-minute-ticker';
import { useTimeGridSelection } from '../../shared/hooks/use-time-grid-selection';
import { useTimedGridDrag } from '../../shared/hooks/use-timed-grid-drag';
import { useTimedGridResize } from '../../shared/hooks/use-timed-grid-resize';
import { TimelineTimeGrid } from '../_components/TimelineTimeGrid';
import { TimelineUnscheduledTasks } from '../_components/TimelineUnscheduledTasks';
import { TIMELINE_SLOT_HEIGHT, TIMELINE_SLOT_MINUTES } from '../constants';
import { buildTimelineDayModel, buildTimelineTimedVisualModel } from '../services/model-service';
import type { TimelineDayViewProps } from '../types';
import type { JSX } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';

const SLOT_COUNT = MINUTES_IN_DAY / TIMELINE_SLOT_MINUTES;

export const TimelineDayView = ({
	app,
	events,
	onOpenNote,
	onSaveEvent,
	onDeleteEvent,
	onMoveEvent,
	onCreateEvent,
	currentDate,
	now: externalNow,
}: TimelineDayViewProps): JSX.Element => {
	const timeGridHeight = `${SLOT_COUNT * TIMELINE_SLOT_HEIGHT}px`;
	const [modal, setModal] = useState<EventModalState | null>(null);
	const [createModal, setCreateModal] = useState<CreateEventState | null>(null);
	const [unscheduledOpen, setUnscheduledOpen] = useState(false);
	const isResizingRef = useRef(false);
	const timeGridRef = useRef<HTMLDivElement | null>(null);
	const tickerNow = useMinuteTicker(!externalNow);
	const now = externalNow ?? tickerNow;

	const dayModel = useMemo(() => {
		return buildTimelineDayModel(events, currentDate);
	}, [currentDate, events]);

	const { dayCell, dayKey, eventSegments, unscheduledTasks } = dayModel;
	const dateKeys = useMemo(() => [dayKey], [dayKey]);

	const { timedResizing, timedResizeRange, handleTimedResizeStart } = useTimedGridResize({
		timeGridRef,
		dateKeys,
		slotHeight: TIMELINE_SLOT_HEIGHT,
		slotMinutes: TIMELINE_SLOT_MINUTES,
		isResizingRef,
		onSaveEvent,
	});

	const {
		timedDragging,
		timedDragRange,
		timedDragColorValue,
		handleTimedDragStart,
		handleTimedDragEnd,
		handleTimedEventDragOver,
		handleTimedEventDrop,
	} = useTimedGridDrag({
		timeGridRef,
		dateKeys,
		slotHeight: TIMELINE_SLOT_HEIGHT,
		slotMinutes: TIMELINE_SLOT_MINUTES,
		defaultEventColor: DEFAULT_EVENT_COLOR,
		isResizingRef,
		onMoveEvent,
	});

	const { timeSelection, timeSelectionRange, endSelection, handleTimeGridPointerDown } =
		useTimeGridSelection({
			dateKeys,
			slotHeight: TIMELINE_SLOT_HEIGHT,
			stepMinutes: TIMELINE_SLOT_MINUTES,
			defaultTaskEvent: true,
			isSelectionBlocked: Boolean(timedResizing || timedDragging),
			setCreateModal,
		});

	const { handleEventClick, handleToggleCompleted } = useEventInteractionHandlers({
		app,
		modal,
		setModal,
		createModal,
		setCreateModal,
		selectionIsSelecting: timeSelection.isSelecting,
		endSelection,
		isResizingRef,
		onSaveEvent,
		onCreateEvent,
		onDeleteEvent,
		onOpenNote,
	});

	const { timedEventsForDay, showNowIndicator, nowTop } = useMemo(() => {
		return buildTimelineTimedVisualModel({
			eventSegments,
			dayKey,
			dayDate: dayCell.date,
			timedResizing,
			timedResizeRange,
			now,
			slotMinutes: TIMELINE_SLOT_MINUTES,
			slotHeight: TIMELINE_SLOT_HEIGHT,
		});
	}, [dayCell.date, dayKey, eventSegments, now, timedResizeRange, timedResizing]);

	return (
		<div className="flex min-h-0 w-full flex-1 flex-col overflow-x-hidden">
			<div className="relative min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto outline outline-1 outline-offset-[-1px] outline-[color:var(--background-modifier-border)] [-ms-overflow-style:none] [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-0 [&::-webkit-scrollbar-thumb]:bg-transparent [&::-webkit-scrollbar-track]:bg-transparent">
				<div className="sticky top-0 z-60 bg-[var(--background-primary)]">
					<TimelineUnscheduledTasks
						tasks={unscheduledTasks}
						isOpen={unscheduledOpen}
						onToggle={() => setUnscheduledOpen((current) => !current)}
						onEventClick={handleEventClick}
						onToggleCompleted={handleToggleCompleted}
					/>
				</div>
				<TimelineTimeGrid
					date={dayCell.date}
					now={now}
					timedEvents={timedEventsForDay}
					nowTop={nowTop}
					showNowIndicator={showNowIndicator}
					onEventClick={handleEventClick}
					onToggleCompleted={handleToggleCompleted}
					SLOT_HEIGHT={TIMELINE_SLOT_HEIGHT}
					SLOT_MINUTES={TIMELINE_SLOT_MINUTES}
					timeGridHeight={timeGridHeight}
					selectionRange={timeSelectionRange}
					onTimeGridPointerDown={handleTimeGridPointerDown}
					onTimedResizeStart={handleTimedResizeStart}
					timedResizingId={timedResizing?.id ?? null}
					timedDraggingId={timedDragging?.id ?? null}
					onTimedEventDragStart={handleTimedDragStart}
					onTimedEventDragEnd={handleTimedDragEnd}
					onTimedEventDragOver={handleTimedEventDragOver}
					onTimedEventDrop={handleTimedEventDrop}
					timeGridRef={timeGridRef}
					timedResizeRange={timedResizeRange}
					timedDragRange={timedDragRange}
					timedDragColor={timedDragColorValue}
				/>
			</div>
		</div>
	);
};

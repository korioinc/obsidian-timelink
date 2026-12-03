import {
	DEFAULT_EVENT_COLOR,
	MINUTES_IN_DAY,
	isSameDay,
	isTimedEvent,
} from '../../shared/event/model-utils';
import { useMinuteTicker } from '../../shared/hooks/use-minute-ticker';
import { useTimedGridDrag } from '../../shared/hooks/use-timed-grid-drag';
import { useTimedGridResize } from '../../shared/hooks/use-timed-grid-resize';
import { deriveNowIndicatorState } from '../../shared/time-grid/timed-events-grid';
import { SLOT_MINUTES } from '../constants';
import { buildEventSegmentsWithLocations } from '../services/interaction/derivers';
import { createDragImage } from '../services/interaction/drag';
import type { CalendarViewProps, DayWeekMode } from '../types';
import {
	buildTimedPlacementsForDays,
	deriveSelectionEndIndexForMode,
	deriveTimedDatesForMode,
	deriveTimedPlacementDays,
} from '../utils/day-week-grid';
import { getSelectionSpanForWeek } from '../utils/week-event-layout';
import { useAllDayEventInteractions } from './use-all-day-event-interactions';
import { useCalendarGridData } from './use-calendar-grid-data';
import {
	useCalendarInteractionHandlers,
	useCalendarModalState,
} from './use-calendar-interaction-handlers';
import { useCalendarSelections } from './use-calendar-selections';
import { useSyncedCurrentDate } from './use-date-sync';
import { useMemo, useRef } from 'preact/hooks';

export const SLOT_HEIGHT = 28;
const SLOT_COUNT = MINUTES_IN_DAY / SLOT_MINUTES;

type UseDayWeekCalendarControllerParams = CalendarViewProps & { mode: DayWeekMode };

export const useDayWeekCalendarController = ({
	mode,
	app,
	events,
	onOpenNote,
	onSaveEvent,
	onDeleteEvent,
	onMoveEvent,
	onCreateEvent,
	initialDate,
	now,
}: UseDayWeekCalendarControllerParams) => {
	const { currentDate } = useSyncedCurrentDate(initialDate);
	const tickerNow = useMinuteTicker(!now);
	const effectiveNow = now ?? tickerNow;
	const isResizingRef = useRef(false);
	const popoverDragRef = useRef(false);
	const timeGridRef = useRef<HTMLDivElement | null>(null);

	const { grid, gridByIndex, indexByDateKey, dateKeys, gridRef, getDateKeyFromPointer } =
		useCalendarGridData({
			currentDate,
			view: mode,
			weekStartsOn: 0,
		});
	const firstCell = grid[0] ?? { date: currentDate };

	const allSegments = useMemo(() => buildEventSegmentsWithLocations(events, grid), [events, grid]);
	const allDaySegments = useMemo(
		() => allSegments.filter((segment) => segment.event.allDay || !isTimedEvent(segment.event)),
		[allSegments],
	);
	const timedSegments = useMemo(
		() => allSegments.filter((segment) => !segment.event.allDay && isTimedEvent(segment.event)),
		[allSegments],
	);

	const modalState = useCalendarModalState();
	const timeGridHeight = `${SLOT_COUNT * SLOT_HEIGHT}px`;

	const {
		dragging,
		allDayResizing,
		dragRange,
		resizeRange,
		dragHoverIndex,
		handleDragStart,
		handleDragEnd,
		handleResizeBarStart,
		handleDragOverCapture,
		handleDragEnterCapture,
		handleDropCapture,
	} = useAllDayEventInteractions({
		getDateKeyFromPointer,
		indexByDateKey,
		onMoveEvent,
		onSaveEvent,
		isResizingRef,
		popoverDragRef,
		gridRef,
	});

	const { timedResizing, timedResizeRange, handleTimedResizeStart } = useTimedGridResize({
		timeGridRef,
		dateKeys,
		slotHeight: SLOT_HEIGHT,
		slotMinutes: SLOT_MINUTES,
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
		slotHeight: SLOT_HEIGHT,
		slotMinutes: SLOT_MINUTES,
		defaultEventColor: DEFAULT_EVENT_COLOR,
		isResizingRef,
		onMoveEvent,
		onDragPreview: createDragImage,
	});

	const {
		selection,
		selectionRange,
		timeSelection,
		timeSelectionRange,
		beginSelection,
		updateSelection,
		endSelection,
		handleTimeGridPointerDown,
	} = useCalendarSelections({
		indexByDateKey,
		dateKeys,
		slotHeight: SLOT_HEIGHT,
		setCreateModal: modalState.setCreateModal,
		isSelectionBlocked: Boolean(dragging || allDayResizing || timedResizing || timedDragging),
		gridRef,
	});

	const { handleDateClick, handleEventClick, handleToggleCompleted } =
		useCalendarInteractionHandlers({
			app,
			modal: modalState.modal,
			setModal: modalState.setModal,
			createModal: modalState.createModal,
			setCreateModal: modalState.setCreateModal,
			selectionIsSelecting: selection.isSelecting || timeSelection.isSelecting,
			endSelection,
			isResizingRef,
			onSaveEvent,
			onCreateEvent,
			onDeleteEvent,
			onOpenNote,
		});

	const timedDates = useMemo(
		() => deriveTimedDatesForMode(mode, grid, firstCell),
		[mode, grid, firstCell.date],
	);

	const timedEvents = useMemo(
		() =>
			buildTimedPlacementsForDays({
				days: deriveTimedPlacementDays(timedDates),
				segments: timedSegments,
				timedResizing,
				timedResizeRange,
			}),
		[timedDates, timedSegments, timedResizing, timedResizeRange],
	);

	const { todayIndex, showNowIndicator, nowTop } = useMemo(
		() =>
			deriveNowIndicatorState({
				dates: timedDates,
				isToday: (date) => isSameDay(date, effectiveNow),
				now: effectiveNow,
				slotMinutes: SLOT_MINUTES,
				slotHeight: SLOT_HEIGHT,
			}),
		[timedDates, effectiveNow],
	);

	const selectionSpan = useMemo(
		() => getSelectionSpanForWeek(selectionRange, 0, deriveSelectionEndIndexForMode(mode)),
		[mode, selectionRange],
	);

	return {
		now: effectiveNow,
		grid,
		gridByIndex,
		indexByDateKey,
		gridRef,
		firstCell,
		eventSegments: allDaySegments,
		dragging,
		allDayResizing,
		dragRange,
		resizeRange,
		dragHoverIndex,
		handleDragStart,
		handleDragEnd,
		handleResizeBarStart,
		handleDragOverCapture,
		handleDragEnterCapture,
		handleDropCapture,
		selection,
		selectionSpan,
		timeSelectionRange,
		beginSelection,
		updateSelection,
		handleDateClick,
		handleEventClick,
		handleToggleCompleted,
		timedEvents,
		todayIndex,
		showNowIndicator,
		nowTop,
		timeGridHeight,
		timeGridRef,
		timedResizing,
		timedDragging,
		timedResizeRange,
		timedDragRange,
		timedDragColorValue,
		handleTimedResizeStart,
		handleTimedDragStart,
		handleTimedDragEnd,
		handleTimedEventDragOver,
		handleTimedEventDrop,
		handleTimeGridPointerDown,
	};
};

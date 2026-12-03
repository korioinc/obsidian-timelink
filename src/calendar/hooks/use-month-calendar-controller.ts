import { useMinuteTicker } from '../../shared/hooks/use-minute-ticker';
import { buildEventSegmentsWithLocations } from '../services/interaction/derivers';
import type { MonthCalendarProps } from '../types';
import { buildMoreMenuEvents } from '../utils/more-menu-events';
import { useAllDayEventInteractions } from './use-all-day-event-interactions';
import { useCalendarGridData } from './use-calendar-grid-data';
import {
	useCalendarInteractionHandlers,
	useCalendarModalState,
	useCalendarMoreMenuState,
} from './use-calendar-interaction-handlers';
import { useDateSelection } from './use-calendar-selections';
import { useSyncedCurrentDate } from './use-date-sync';
import { useEffect, useMemo, useRef } from 'preact/hooks';

export const useMonthCalendarController = ({
	app,
	events,
	onOpenNote,
	onSaveEvent,
	onDeleteEvent,
	onMoveEvent,
	onCreateEvent,
	initialDate,
	now,
}: MonthCalendarProps) => {
	const { currentDate } = useSyncedCurrentDate(initialDate);
	const tickerNow = useMinuteTicker(!now);
	const effectiveNow = now ?? tickerNow;
	const modalState = useCalendarModalState();
	const moreMenuState = useCalendarMoreMenuState();
	const popoverDragRef = useRef(false);
	const isResizingRef = useRef(false);

	const {
		grid,
		gridByIndex,
		indexByDateKey,
		gridRef: dayGridRef,
		getDateKeyFromPointer,
	} = useCalendarGridData({
		currentDate,
		view: 'month',
		weekStartsOn: 0,
	});

	useEffect(() => {
		moreMenuState.setMoreMenu(null);
	}, [currentDate, moreMenuState.setMoreMenu]);

	const eventSegments = useMemo(
		() => buildEventSegmentsWithLocations(events, grid),
		[events, grid],
	);

	const {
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
	} = useAllDayEventInteractions({
		getDateKeyFromPointer,
		indexByDateKey,
		onMoveEvent,
		onSaveEvent,
		isResizingRef,
		popoverDragRef,
		gridRef: dayGridRef,
	});

	const { selection, selectionRange, beginSelection, updateSelection, endSelection } =
		useDateSelection({
			indexByDateKey,
			setCreateModal: modalState.setCreateModal,
			isSelectionBlocked: Boolean(dragging || allDayResizing || moreMenuState.moreMenu),
			gridRef: dayGridRef,
		});

	const { handleDateClick, handleEventClick, handleToggleCompleted } =
		useCalendarInteractionHandlers({
			app,
			modal: modalState.modal,
			setModal: modalState.setModal,
			createModal: modalState.createModal,
			setCreateModal: modalState.setCreateModal,
			dateClick: {
				moreMenu: moreMenuState.moreMenu,
				setMoreMenu: moreMenuState.setMoreMenu,
				dragging,
				popoverDragRef,
			},
			selectionIsSelecting: selection.isSelecting,
			endSelection,
			isResizingRef,
			onSaveEvent,
			onCreateEvent,
			onDeleteEvent,
			onOpenNote,
		});

	const moreMenuEvents = useMemo(
		() => buildMoreMenuEvents({ eventSegments, indexByDateKey, moreMenu: moreMenuState.moreMenu }),
		[eventSegments, indexByDateKey, moreMenuState.moreMenu],
	);

	return {
		now: effectiveNow,
		dayGridRef,
		gridByIndex,
		selection,
		selectionRange,
		eventSegments,
		indexByDateKey,
		dragRange,
		resizeRange,
		dragHoverIndex,
		dragging,
		resizing: allDayResizing,
		moreMenu: moreMenuState.moreMenu,
		moreMenuEvents,
		beginSelection,
		updateSelection,
		handleDateClick,
		handleDragStart,
		handleDragEnd,
		handleResizeBarStart,
		handleEventClick,
		handleToggleCompleted,
		handleCloseMoreMenu: moreMenuState.handleCloseMoreMenu,
		beginDragFromPopover,
		setMoreMenu: moreMenuState.setMoreMenu,
		handleDragOverCapture,
		handleDragEnterCapture,
		handleDropCapture,
	};
};

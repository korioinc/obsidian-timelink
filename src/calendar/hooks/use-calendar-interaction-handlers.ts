import {
	useEventInteractionHandlers,
	type UseEventInteractionHandlersParams,
} from '../../shared/hooks/use-event-interaction-handlers';
import { buildEmptyCreateEventState } from '../services/interaction/selection';
import type { CreateEventState, EventModalState, EventSegment } from '../types';
import { useCallback, useMemo, useRef, useState } from 'preact/hooks';

type DateClickParams = {
	moreMenu: { dateKey: string } | null;
	setMoreMenu: (next: { dateKey: string } | null) => void;
	dragging: EventSegment | null;
	popoverDragRef: { current: boolean };
};

type UseCalendarInteractionHandlersParams = UseEventInteractionHandlersParams & {
	dateClick?: DateClickParams;
};

type CalendarModalState = {
	modal: EventModalState | null;
	setModal: (next: EventModalState | null) => void;
	createModal: CreateEventState | null;
	setCreateModal: (next: CreateEventState | null) => void;
};

type CalendarMoreMenuState = {
	moreMenu: { dateKey: string } | null;
	setMoreMenu: (next: { dateKey: string } | null) => void;
	handleCloseMoreMenu: () => void;
};

export const useCalendarModalState = (): CalendarModalState => {
	const [modal, setModal] = useState<EventModalState | null>(null);
	const [createModal, setCreateModal] = useState<CreateEventState | null>(null);
	return {
		modal,
		setModal,
		createModal,
		setCreateModal,
	};
};

export const useCalendarMoreMenuState = (): CalendarMoreMenuState => {
	const [moreMenu, setMoreMenu] = useState<{ dateKey: string } | null>(null);
	const handleCloseMoreMenu = useCallback(() => {
		setMoreMenu(null);
	}, []);
	return {
		moreMenu,
		setMoreMenu,
		handleCloseMoreMenu,
	};
};

export const handleDateClickFactory = (
	getMoreMenu: () => { dateKey: string } | null,
	getDragging: () => EventSegment | null,
	popoverDragRef: { current: boolean },
	closeMoreMenu: () => void,
	setCreateModal: (next: CreateEventState) => void,
) => {
	return (dateKey: string) => {
		if (getDragging() || popoverDragRef.current) return;
		if (getMoreMenu()) {
			closeMoreMenu();
			return;
		}
		setCreateModal(buildEmptyCreateEventState(dateKey));
	};
};

export const useCalendarInteractionHandlers = ({
	app,
	modal,
	createModal,
	setModal,
	setCreateModal,
	dateClick,
	selectionIsSelecting,
	endSelection,
	isResizingRef,
	onSaveEvent,
	onCreateEvent,
	onDeleteEvent,
	onOpenNote,
}: UseCalendarInteractionHandlersParams) => {
	const fallbackPopoverDragRef = useRef(false);
	const latestDateClickRef = useRef(dateClick);
	const latestSetCreateModalRef = useRef(setCreateModal);
	latestDateClickRef.current = dateClick;
	latestSetCreateModalRef.current = setCreateModal;

	const handleDateClick = useMemo(
		() =>
			handleDateClickFactory(
				() => latestDateClickRef.current?.moreMenu ?? null,
				() => latestDateClickRef.current?.dragging ?? null,
				{
					get current() {
						return (latestDateClickRef.current?.popoverDragRef ?? fallbackPopoverDragRef).current;
					},
				},
				() => latestDateClickRef.current?.setMoreMenu(null),
				(next) => latestSetCreateModalRef.current(next),
			),
		[],
	);

	const handlers = useEventInteractionHandlers({
		app,
		modal,
		setModal,
		createModal,
		setCreateModal,
		selectionIsSelecting,
		endSelection,
		isResizingRef,
		onSaveEvent,
		onCreateEvent,
		onDeleteEvent,
		onOpenNote,
	});

	return {
		handleDateClick,
		handleEventClick: handlers.handleEventClick,
		handleToggleCompleted: handlers.handleToggleCompleted,
	};
};

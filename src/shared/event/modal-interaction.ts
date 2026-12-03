import {
	buildCreatedEventFromDraft,
	buildEditedEventFromDraft,
	buildEventModalState,
	resolveDraftEndDate,
	validateEventDraft,
	type EventDraft,
} from './event-draft';
import type {
	CalendarEvent,
	CreateEventState,
	DeleteEventConfirmationResult,
	DeleteEventOptions,
	EditableEventResponse,
	EventModalState,
	EventSegment,
} from './types';

type EventChangeHandler = (
	next: EditableEventResponse,
	previous: EditableEventResponse,
) => Promise<boolean | void> | boolean | void;

type CreateEventHandler = (event: CalendarEvent) => Promise<boolean | void> | boolean | void;

type DeleteEventHandler = (
	event: EditableEventResponse,
	options?: DeleteEventOptions,
) => Promise<boolean | void> | boolean | void;

type DeleteEventConfirmation = (
	event: EditableEventResponse,
) => Promise<DeleteEventConfirmationResult> | DeleteEventConfirmationResult;

export type ModalInFlightRefs = {
	saving: { current: boolean };
	creating: { current: boolean };
	deleting: { current: boolean };
};

const createInFlightRefs = (): ModalInFlightRefs => ({
	saving: { current: false },
	creating: { current: false },
	deleting: { current: false },
});

const runGuardedModalAction = (
	inFlightRef: { current: boolean },
	execute: () => Promise<boolean | void> | boolean | void,
	isTargetModalStillOpen: () => boolean,
	onSuccess: () => void,
	onUnexpectedError: (error: unknown) => void,
): void => {
	if (inFlightRef.current) return;
	inFlightRef.current = true;
	let completedSync = false;
	try {
		const result = execute();
		if (result instanceof Promise) {
			void result.then(
				(resolved) => {
					inFlightRef.current = false;
					if (resolved !== false && isTargetModalStillOpen()) {
						onSuccess();
					}
				},
				(error: unknown) => {
					inFlightRef.current = false;
					onUnexpectedError(error);
				},
			);
			return;
		}
		completedSync = true;
		inFlightRef.current = false;
		if (result !== false && isTargetModalStillOpen()) {
			onSuccess();
		}
	} catch (error) {
		if (!completedSync) {
			inFlightRef.current = false;
		}
		onUnexpectedError(error);
	}
};

type BuildModalActionHandlersParams = {
	modal?: EventModalState | null;
	getModal?: () => EventModalState | null;
	setModal: (next: EventModalState | null) => void;
	onDeleteEvent: DeleteEventHandler;
	confirmDeleteEvent?: DeleteEventConfirmation;
	onOpenNote: (path: string) => void;
	notice: (message: string) => void;
	deletingRef?: { current: boolean };
	savingRef?: { current: boolean };
};

export const buildModalActionHandlers = ({
	modal,
	getModal = () => modal ?? null,
	setModal,
	onDeleteEvent,
	confirmDeleteEvent,
	onOpenNote,
	notice,
	deletingRef = { current: false },
	savingRef = { current: false },
}: BuildModalActionHandlersParams) => {
	const handleModalDelete = () => {
		const targetModal = getModal();
		if (!targetModal || deletingRef.current || savingRef.current) return;
		const eventToDelete: EditableEventResponse = [
			targetModal.segment.event,
			targetModal.segment.location,
		];
		deletingRef.current = true;
		void (async () => {
			try {
				const result = confirmDeleteEvent
					? await confirmDeleteEvent(eventToDelete)
					: { approved: true, deleteLinkedNote: false };
				if (!result.approved) return;
				const deleteResult = onDeleteEvent(eventToDelete, {
					deleteLinkedNote: result.deleteLinkedNote,
				});
				const deleted = deleteResult instanceof Promise ? await deleteResult : deleteResult;
				if (deleted !== false && getModal() === targetModal) {
					setModal(null);
				}
			} catch (error) {
				console.error('Failed to delete calendar event', error);
				notice('Failed to delete the event.');
			} finally {
				deletingRef.current = false;
			}
		})();
	};

	const handleOpenNote = () => {
		const activeModal = getModal();
		if (!activeModal?.segment.location.file.path) {
			notice('Unable to find the note path.');
			return;
		}
		onOpenNote(activeModal.segment.location.file.path);
	};

	const handleCloseEditModal = () => {
		setModal(null);
	};

	return { handleModalDelete, handleOpenNote, handleCloseEditModal };
};

export const handleToggleCompletedFactory = (onSaveEvent: EventChangeHandler) => {
	return (segment: EventSegment) => {
		if (!segment.event.taskEvent) return;
		const previous: EditableEventResponse = [segment.event, segment.location];
		const nextEvent: CalendarEvent = {
			...segment.event,
			completed: !segment.event.completed,
		};
		void onSaveEvent([nextEvent, segment.location], previous);
	};
};

export const createGridEventClickHandler = (
	setModal: (next: EventModalState) => void,
	endSelection: () => void,
	isSelecting: () => boolean,
	isResizingRef: { current: boolean },
) => {
	return (segment: EventSegment) => {
		if (isResizingRef.current) {
			return;
		}
		if (isSelecting()) {
			endSelection();
		}
		setModal(buildEventModalState(segment));
	};
};

type DraftSubmissionOptions<TTarget> = {
	inFlightRef: { current: boolean };
	busyRef?: { current: boolean };
	getTargetModal: () => TTarget | null;
	setTargetModal: (next: TTarget | null) => void;
	getFallbackSource: (target: TTarget) => {
		date: string;
		endDate?: string | null;
		allDay: boolean;
		startTime?: string | null;
		endTime?: string | null;
	};
	execute: (
		target: TTarget,
		draft: EventDraft,
		normalizedEndDate: string | undefined,
	) => Promise<boolean | void> | boolean | void;
	notice: (message: string) => void;
	errorLogMessage: string;
	errorNoticeMessage: string;
};

const createDraftSubmissionHandler = <TTarget>({
	inFlightRef,
	busyRef,
	getTargetModal,
	setTargetModal,
	getFallbackSource,
	execute,
	notice,
	errorLogMessage,
	errorNoticeMessage,
}: DraftSubmissionOptions<TTarget>) => {
	return (draft: EventDraft) => {
		if (inFlightRef.current || busyRef?.current) return;
		const targetModal = getTargetModal();
		if (!targetModal) return;
		const normalizedEndDate = resolveDraftEndDate(draft, getFallbackSource(targetModal));
		const validationError = validateEventDraft(draft, normalizedEndDate);
		if (validationError) {
			notice(validationError);
			return;
		}
		runGuardedModalAction(
			inFlightRef,
			() => execute(targetModal, draft, normalizedEndDate),
			() => getTargetModal() === targetModal,
			() => setTargetModal(null),
			(error) => {
				console.error(errorLogMessage, error);
				notice(errorNoticeMessage);
			},
		);
	};
};

export const handleModalSaveFactory = (
	getModal: () => EventModalState | null,
	onSaveEvent: EventChangeHandler,
	setModal: (next: EventModalState | null) => void,
	notice: (message: string) => void,
	savingRef: { current: boolean } = { current: false },
	deletingRef?: { current: boolean },
) =>
	createDraftSubmissionHandler({
		inFlightRef: savingRef,
		busyRef: deletingRef,
		getTargetModal: getModal,
		setTargetModal: setModal,
		getFallbackSource: (targetModal) => ({
			date: targetModal.segment.event.date ?? targetModal.date,
			endDate: targetModal.segment.event.endDate,
			allDay: targetModal.segment.event.allDay,
			startTime: targetModal.segment.event.startTime,
			endTime: targetModal.segment.event.endTime,
		}),
		execute: (targetModal, draft, normalizedEndDate) => {
			const previous: EditableEventResponse = [
				targetModal.segment.event,
				targetModal.segment.location,
			];
			const next: EditableEventResponse = [
				buildEditedEventFromDraft(targetModal, draft, normalizedEndDate),
				targetModal.segment.location,
			];
			return onSaveEvent(next, previous);
		},
		notice,
		errorLogMessage: 'Failed to save calendar event',
		errorNoticeMessage: 'Failed to save the event.',
	});

export const handleCreateSaveFactory = (
	getCreateModal: () => CreateEventState | null,
	onCreateEvent: CreateEventHandler,
	setCreateModal: (next: CreateEventState | null) => void,
	notice: (message: string) => void,
	creatingRef: { current: boolean } = { current: false },
) =>
	createDraftSubmissionHandler({
		inFlightRef: creatingRef,
		getTargetModal: getCreateModal,
		setTargetModal: setCreateModal,
		getFallbackSource: (targetModal) => ({
			date: targetModal.startDate,
			endDate: targetModal.endDate,
			allDay: targetModal.allDay,
			startTime: targetModal.startTime,
			endTime: targetModal.endTime,
		}),
		execute: (_targetModal, draft, normalizedEndDate) =>
			onCreateEvent(buildCreatedEventFromDraft(draft, normalizedEndDate)),
		notice,
		errorLogMessage: 'Failed to create calendar event',
		errorNoticeMessage: 'Failed to create the event.',
	});

export type BuildEventInteractionHandlersParams = {
	modal?: EventModalState | null;
	getModal?: () => EventModalState | null;
	setModal: (next: EventModalState | null) => void;
	createModal?: CreateEventState | null;
	getCreateModal?: () => CreateEventState | null;
	setCreateModal: (next: CreateEventState | null) => void;
	selectionIsSelecting: boolean;
	endSelection: () => void;
	isResizingRef: { current: boolean };
	inFlightRefs?: ModalInFlightRefs;
	onSaveEvent: EventChangeHandler;
	onCreateEvent: CreateEventHandler;
	onDeleteEvent: DeleteEventHandler;
	confirmDeleteEvent?: DeleteEventConfirmation;
	onOpenNote: (path: string) => void;
	notice: (message: string) => void;
};

export const createEventInteractionHandlers = ({
	modal,
	getModal = () => modal ?? null,
	setModal,
	createModal,
	getCreateModal = () => createModal ?? null,
	setCreateModal,
	selectionIsSelecting,
	endSelection,
	isResizingRef,
	inFlightRefs = createInFlightRefs(),
	onSaveEvent,
	onCreateEvent,
	onDeleteEvent,
	confirmDeleteEvent,
	onOpenNote,
	notice,
}: BuildEventInteractionHandlersParams) => {
	const handleModalSave = handleModalSaveFactory(
		getModal,
		onSaveEvent,
		setModal,
		notice,
		inFlightRefs.saving,
		inFlightRefs.deleting,
	);
	const handleCreateSave = handleCreateSaveFactory(
		getCreateModal,
		onCreateEvent,
		setCreateModal,
		notice,
		inFlightRefs.creating,
	);
	const handleEventClick = createGridEventClickHandler(
		(next) => setModal(next),
		endSelection,
		() => selectionIsSelecting,
		isResizingRef,
	);
	const handleToggleCompleted = handleToggleCompletedFactory(onSaveEvent);

	const { handleModalDelete, handleOpenNote, handleCloseEditModal } = buildModalActionHandlers({
		getModal,
		setModal,
		onDeleteEvent,
		confirmDeleteEvent,
		onOpenNote,
		notice,
		deletingRef: inFlightRefs.deleting,
		savingRef: inFlightRefs.saving,
	});

	const handleCloseCreateModal = () => {
		setCreateModal(null);
	};

	return {
		handleEventClick,
		handleToggleCompleted,
		handleModalSave,
		handleCreateSave,
		handleModalDelete,
		handleOpenNote,
		handleCloseEditModal,
		handleCloseCreateModal,
	};
};

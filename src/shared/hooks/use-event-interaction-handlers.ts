import { requestDeleteEventConfirmation } from '../event-form/delete-event-confirmation';
import {
	createEventInteractionHandlers,
	type BuildEventInteractionHandlersParams,
	type ModalInFlightRefs,
} from '../event/modal-interaction';
import type { CreateEventState, EventModalState } from '../event/types';
import { useEventModals } from './use-event-modals';
import { Notice, type App } from 'obsidian';
import { useCallback, useEffect, useMemo, useRef } from 'preact/hooks';

export type UseEventInteractionHandlersParams = Omit<
	BuildEventInteractionHandlersParams,
	'confirmDeleteEvent' | 'notice' | 'getModal' | 'getCreateModal' | 'inFlightRefs'
> & {
	app: App;
	modal: EventModalState | null;
	createModal: CreateEventState | null;
};

export const useEventInteractionHandlers = ({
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
}: UseEventInteractionHandlersParams) => {
	const notice = useCallback((message: string) => {
		new Notice(message);
	}, []);
	const latestModalRef = useRef(modal);
	const latestCreateModalRef = useRef(createModal);
	latestModalRef.current = modal;
	latestCreateModalRef.current = createModal;

	const savingRef = useRef(false);
	const creatingRef = useRef(false);
	const deletingRef = useRef(false);
	const inFlightRefs = useMemo<ModalInFlightRefs>(
		() => ({
			saving: savingRef,
			creating: creatingRef,
			deleting: deletingRef,
		}),
		[],
	);

	const deleteConfirmationController = useMemo(() => new AbortController(), []);
	useEffect(
		() => () => {
			deleteConfirmationController.abort();
		},
		[deleteConfirmationController],
	);
	const handlers = useMemo(
		() =>
			createEventInteractionHandlers({
				getModal: () => latestModalRef.current,
				setModal,
				getCreateModal: () => latestCreateModalRef.current,
				setCreateModal,
				selectionIsSelecting,
				endSelection,
				isResizingRef,
				inFlightRefs,
				onSaveEvent,
				onCreateEvent,
				onDeleteEvent,
				confirmDeleteEvent: (entry) =>
					requestDeleteEventConfirmation(app, entry[1], deleteConfirmationController.signal),
				onOpenNote,
				notice,
			}),
		[
			app,
			deleteConfirmationController,
			endSelection,
			inFlightRefs,
			isResizingRef,
			notice,
			onCreateEvent,
			onDeleteEvent,
			onOpenNote,
			onSaveEvent,
			selectionIsSelecting,
			setCreateModal,
			setModal,
		],
	);

	useEventModals({
		app,
		modal,
		createModal,
		onEditSave: handlers.handleModalSave,
		onEditDelete: handlers.handleModalDelete,
		onOpenNote: handlers.handleOpenNote,
		onCloseEdit: handlers.handleCloseEditModal,
		onCreateSave: handlers.handleCreateSave,
		onCloseCreate: handlers.handleCloseCreateModal,
	});

	return handlers;
};

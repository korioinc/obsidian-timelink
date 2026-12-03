import { normalizeMarkdownNewlines } from '../../shared/frontmatter/markdown-frontmatter';
import { runActionWithErrorNotice } from '../../shared/view/workspace-navigation';
import type { KanbanRootActionHandlers, RemoveCardOptions } from '../types';
import type { CrossBoardCardMovePayload } from '../utils/card-dnd';
import type {
	KanbanViewCardActionsServiceContext,
	KanbanViewCrossBoardServiceContext,
	KanbanViewServiceContext,
} from './board-mutations';
import {
	addCard,
	addLane,
	type BoardMutation,
	findCardBlockId,
	generateBlockId,
	insertCardAt,
	moveCard,
	removeLane,
	reorderLanesByOrder,
	updateCardBlockId,
	updateCardTitle,
	updateLaneTitle,
} from './board-operations';
import {
	type CardActionContext,
	copyCardLink,
	createNoteFromCard,
	removeCardWithLinkedCleanup,
} from './card-actions';
import { createEventFromCard } from './card-event-creation';
import { buildCardTitleWithPrimaryLink } from './card-link-resolver';
import type { TFile } from 'obsidian';

const applyConfirmedBoardMutation = async (
	context: Pick<KanbanViewServiceContext, 'applyBoardMutation'>,
	mutate: BoardMutation,
): Promise<true> => {
	const updated = await context.applyBoardMutation(mutate);
	if (!updated) {
		throw new Error('Board mutation was not applied.');
	}
	return true;
};

const updateCardTitleWithLink = async (
	context: KanbanViewCardActionsServiceContext,
	expectedFile: TFile,
	cardId: string,
	link: string,
	originalTitle: string,
): Promise<void> => {
	if (context.getFile()?.path !== expectedFile.path) {
		throw new Error('Active kanban board changed.');
	}
	const nextTitle = buildCardTitleWithPrimaryLink(link, originalTitle);
	await applyConfirmedBoardMutation(context, (board) => {
		if (context.getFile()?.path !== expectedFile.path) {
			throw new Error('Active kanban board changed.');
		}
		return updateCardTitle(board, cardId, nextTitle);
	});
};

const ensureCardBlockId = async (
	context: KanbanViewCardActionsServiceContext,
	expectedFile: TFile,
	cardId: string,
): Promise<string | null> => {
	if (context.getFile()?.path !== expectedFile.path) return null;
	const board = context.getBoard();
	if (!board) return null;
	const existing = findCardBlockId(board, cardId);
	if (existing) return existing;
	const nextId = generateBlockId();
	await applyConfirmedBoardMutation(context, (nextBoard) => {
		if (context.getFile()?.path !== expectedFile.path) {
			throw new Error('Active kanban board changed.');
		}
		return updateCardBlockId(nextBoard, cardId, nextId);
	});
	return nextId;
};

const createCardActionContext = (
	context: KanbanViewCardActionsServiceContext,
): CardActionContext | null => {
	const file = context.getFile();
	if (!file) return null;
	return {
		app: context.app,
		file,
		board: context.getBoard(),
		calendar: context.calendar,
		getTodayDateKey: context.getTodayDateKey,
		getCardTitle: context.getCardTitle,
		ensureCardBlockId: (cardId) => ensureCardBlockId(context, file, cardId),
		notice: context.notice,
		lockSet: context.cardActionLocks,
		updateCardTitleWithLink: (cardId, link, originalTitle) =>
			updateCardTitleWithLink(context, file, cardId, link, originalTitle),
	};
};

const handleMoveCard = async (
	context: KanbanViewCrossBoardServiceContext,
	cardId: string,
	laneId: string,
	index: number,
): Promise<void> => {
	await applyConfirmedBoardMutation(context, (board) => moveCard(board, cardId, laneId, index));
};

const handleMoveCardFromOtherBoard = async (
	context: KanbanViewCrossBoardServiceContext,
	payload: CrossBoardCardMovePayload,
	laneId: string,
	index: number,
): Promise<void> => {
	const board = context.getBoard();
	const file = context.getFile();
	if (!board || !file) return;
	if (payload.sourceBoardPath === file.path) {
		await handleMoveCard(context, payload.cardId, laneId, index);
		return;
	}
	if (!board.lanes.some((lane) => lane.id === laneId)) return;
	const normalizedTitle = normalizeMarkdownNewlines(payload.title).trim();
	if (!normalizedTitle) return;

	await applyConfirmedBoardMutation(context, (nextBoard) => {
		if (context.getFile()?.path !== file.path) return nextBoard;
		return insertCardAt(nextBoard, laneId, index, {
			title: normalizedTitle,
			blockId: payload.blockId,
			checked: payload.checked,
		});
	});

	let removed: boolean;
	try {
		removed = await context.removeCardFromSourceBoard(payload);
	} catch (error) {
		console.error('Failed to remove source card after cross-board move', error);
		context.notice('Card moved, but source card removal failed. Remove it manually if duplicated.');
		return;
	}
	if (!removed) {
		console.error('Failed to remove source card after cross-board move');
		context.notice('Card moved, but source card removal failed. Remove it manually if duplicated.');
	}
};

export const buildKanbanRootActionHandlers = (
	context: KanbanViewServiceContext,
	closeAddLaneForm: () => void,
): KanbanRootActionHandlers => {
	const notify = context.notice;
	return {
		onCloseAddLaneForm: closeAddLaneForm,
		onAddLane: (title: string) =>
			runActionWithErrorNotice(
				'Failed to add kanban list',
				'Failed to add list.',
				() => applyConfirmedBoardMutation(context, (board) => addLane(board, title)),
				{ notify, rethrow: true },
			),
		onCreateNoteFromCard: (cardId: string) => {
			void runActionWithErrorNotice(
				'Failed to create note from card',
				'Failed to create note from card.',
				async () => {
					const actionContext = createCardActionContext(context);
					if (!actionContext) return;
					await createNoteFromCard(actionContext, cardId);
				},
				{ notify },
			);
		},
		onCopyCardLink: (cardId: string) => {
			void runActionWithErrorNotice(
				'Failed to copy card link',
				'Failed to copy card link.',
				async () => {
					const actionContext = createCardActionContext(context);
					if (!actionContext) return;
					const copied = await copyCardLink(actionContext, cardId);
					if (copied) {
						notify('Card link copied to clipboard.');
					}
				},
				{ notify },
			);
		},
		onCreateEventFromCard: (cardId: string) => {
			void runActionWithErrorNotice(
				'Failed to create event from card',
				'Failed to create event from card.',
				async () => {
					const actionContext = createCardActionContext(context);
					if (!actionContext) return;
					await createEventFromCard(actionContext, cardId);
				},
				{ notify },
			);
		},
		onRemoveLane: (laneId: string) =>
			runActionWithErrorNotice(
				'Failed to remove kanban list',
				'Failed to remove list.',
				() => applyConfirmedBoardMutation(context, (board) => removeLane(board, laneId)),
				{ notify },
			),
		onReorderLanes: (order: string[]) =>
			runActionWithErrorNotice(
				'Failed to reorder kanban lists',
				'Failed to reorder lists.',
				() => applyConfirmedBoardMutation(context, (board) => reorderLanesByOrder(board, order)),
				{ notify },
			),
		onAddCard: (laneId: string, title: string) =>
			runActionWithErrorNotice(
				'Failed to add kanban card',
				'Failed to add card.',
				() => applyConfirmedBoardMutation(context, (board) => addCard(board, laneId, title)),
				{ notify, rethrow: true },
			),
		onUpdateLaneTitle: (laneId: string, title: string) =>
			runActionWithErrorNotice(
				'Failed to update kanban list',
				'Failed to update list.',
				() =>
					applyConfirmedBoardMutation(context, (board) => updateLaneTitle(board, laneId, title)),
				{ notify, rethrow: true },
			),
		onRemoveCard: (cardId: string, options?: RemoveCardOptions) =>
			runActionWithErrorNotice(
				'Failed to remove kanban card',
				'Failed to remove card.',
				() => {
					const sourceFile = context.getFile();
					return removeCardWithLinkedCleanup({
						app: context.app,
						board: context.getBoard(),
						sourceFile,
						cardId,
						options,
						calendar: context.calendar,
						applyBoardMutation: (mutate) =>
							applyConfirmedBoardMutation(context, (nextBoard) => {
								if (sourceFile && context.getFile()?.path !== sourceFile.path) {
									return nextBoard;
								}
								return mutate(nextBoard);
							}),
						notice: notify,
						lockSet: context.cardActionLocks,
					});
				},
				{ notify },
			),
		onUpdateCardTitle: (cardId: string, title: string) =>
			runActionWithErrorNotice(
				'Failed to update kanban card',
				'Failed to update card.',
				() =>
					applyConfirmedBoardMutation(context, (board) => updateCardTitle(board, cardId, title)),
				{ notify, rethrow: true },
			),
		onMoveCard: (cardId: string, laneId: string, index: number) =>
			runActionWithErrorNotice(
				'Failed to move kanban card',
				'Failed to move card.',
				() => handleMoveCard(context, cardId, laneId, index),
				{ notify },
			),
		onMoveCardFromOtherBoard: (payload: CrossBoardCardMovePayload, laneId: string, index: number) =>
			runActionWithErrorNotice(
				'Failed to move kanban card',
				'Failed to move card.',
				() => handleMoveCardFromOtherBoard(context, payload, laneId, index),
				{ notify },
			),
	};
};

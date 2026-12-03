import type { CalendarEventMutationPort } from '../../shared/event/event-service';
import type { EventLocation } from '../../shared/event/types';
import { TIMELINK_CARD_KEY, TIMELINK_EVENT_KEY } from '../../shared/frontmatter/file-frontmatter';
import { sanitizeWikiLinkAlias } from '../../shared/utils/wiki-link';
import type { KanbanBoard, RemoveCardOptions } from '../types';
import { findCardBlockId, findCardById, hasCard, removeCard } from './board-operations';
import {
	ensureCardTextFile,
	resolveCardRemovalTargets,
	resolveEventCardBacklinkFromCardTitle,
	resolveLinkedCardFile,
	splitCardTitle,
	type CardFileLike,
	type CardRemovalApp,
} from './card-link-resolver';
import type { App, TFile } from 'obsidian';

const defaultInFlightCardActions = new Set<string>();

type CardRemovalCalendar = Pick<CalendarEventMutationPort, 'deleteEvent'>;

export type CardActionCalendar = Pick<CalendarEventMutationPort, 'createEvent' | 'deleteEvent'>;

export type CardActionContext = {
	app: App;
	file: TFile;
	board: KanbanBoard | null;
	calendar: CardActionCalendar | null;
	getTodayDateKey: () => string;
	getCardTitle: (cardId: string) => string | null;
	ensureCardBlockId: (cardId: string) => Promise<string | null>;
	updateCardTitleWithLink: (cardId: string, link: string, originalTitle: string) => Promise<void>;
	notice: (message: string) => void;
	lockSet?: Set<string>;
};

type CardRemovalDeps = {
	app: CardRemovalApp;
	board: KanbanBoard | null;
	sourceFile: CardFileLike | null;
	cardId: string;
	options?: RemoveCardOptions;
	calendar: CardRemovalCalendar | null;
	applyBoardMutation: (mutate: (board: KanbanBoard) => KanbanBoard) => Promise<boolean>;
	notice: (message: string) => void;
	lockSet?: Set<string>;
};

export const buildCardActionLockKey = (
	filePath: string | null | undefined,
	cardId: string,
): string => `${filePath ?? 'none'}:${cardId}`;

export async function runWithCardActionLock<T>(
	actionKey: string,
	fallback: T,
	task: () => Promise<T>,
	lockSet: Set<string> = defaultInFlightCardActions,
): Promise<T> {
	if (lockSet.has(actionKey)) return fallback;
	lockSet.add(actionKey);
	try {
		return await task();
	} finally {
		lockSet.delete(actionKey);
	}
}

export async function createNoteFromCard(
	context: CardActionContext,
	cardId: string,
): Promise<void> {
	await runWithCardActionLock(
		buildCardActionLockKey(context.file.path, cardId),
		undefined,
		async () => {
			const title = context.getCardTitle(cardId)?.trim();
			if (!title) return;
			const { titleLine } = splitCardTitle(title);
			if (!titleLine) return;
			const linkedCardFile = resolveLinkedCardFile(context.app, context.file.path, title);
			if (linkedCardFile) {
				context.notice('Card already links to a file.');
				return;
			}
			const newFile = await ensureCardTextFile(context.app, context.file.path, titleLine);
			const leaf = context.app.workspace.getLeaf('split');
			await leaf.openFile(newFile);
			const link = context.app.fileManager.generateMarkdownLink(
				newFile,
				context.file.path,
				'',
				sanitizeWikiLinkAlias(titleLine),
			);
			await context.updateCardTitleWithLink(cardId, link, title);
		},
		context.lockSet,
	);
}

export async function copyCardLink(context: CardActionContext, cardId: string): Promise<boolean> {
	return runWithCardActionLock(
		buildCardActionLockKey(context.file.path, cardId),
		false,
		async () => {
			const clipboard =
				(typeof window !== 'undefined'
					? window.activeDocument?.defaultView?.navigator?.clipboard
					: undefined) ?? (typeof navigator !== 'undefined' ? navigator.clipboard : undefined);
			if (!clipboard) return false;
			if (!context.board || !hasCard(context.board, cardId)) return false;
			const title = context.getCardTitle(cardId)?.trim() ?? '';
			const eventBacklink = resolveEventCardBacklinkFromCardTitle(
				context.app,
				context.file.path,
				title,
				TIMELINK_EVENT_KEY,
				TIMELINK_CARD_KEY,
			);
			if (eventBacklink) {
				await clipboard.writeText(eventBacklink);
				return true;
			}
			const existingBlockId = findCardBlockId(context.board, cardId);
			if (existingBlockId) {
				const fallbackLink = context.app.fileManager.generateMarkdownLink(
					context.file,
					'',
					`#^${existingBlockId}`,
				);
				await clipboard.writeText(fallbackLink);
				return true;
			}
			const nextId = await context.ensureCardBlockId(cardId);
			if (!nextId) return false;
			const fallbackLink = context.app.fileManager.generateMarkdownLink(
				context.file,
				'',
				`#^${nextId}`,
			);
			await clipboard.writeText(fallbackLink);
			return true;
		},
		context.lockSet,
	);
}

function buildEventLocation(file: CardFileLike): EventLocation {
	return {
		file: { path: file.path },
		lineNumber: undefined,
	};
}

export async function removeCardWithLinkedCleanup({
	app,
	board,
	sourceFile,
	cardId,
	options,
	calendar,
	applyBoardMutation,
	notice,
	lockSet,
}: CardRemovalDeps): Promise<void> {
	const lockKey = buildCardActionLockKey(sourceFile?.path, cardId);
	await runWithCardActionLock(
		lockKey,
		undefined,
		async () => {
			if (!board) return;
			if (!options?.deleteLinkedNote || !sourceFile) {
				await applyBoardMutation((nextBoard) => removeCard(nextBoard, cardId));
				return;
			}
			const card = findCardById(board, cardId);
			if (!card) return;

			const targets = resolveCardRemovalTargets(
				app,
				sourceFile.path,
				card.title,
				TIMELINK_EVENT_KEY,
			);
			if (!targets.linkedCardFile) {
				await applyBoardMutation((nextBoard) => removeCard(nextBoard, cardId));
				return;
			}

			if (targets.linkedEventFile && !calendar) {
				notice('Calendar is not ready. Card was not removed.');
				return;
			}

			let cardRemoved: boolean;
			let cardWasPresent = false;
			try {
				cardRemoved = await applyBoardMutation((nextBoard) => {
					if (!hasCard(nextBoard, cardId)) return nextBoard;
					cardWasPresent = true;
					return removeCard(nextBoard, cardId);
				});
			} catch (error) {
				console.error('Failed to remove card before linked cleanup', error);
				notice(
					targets.linkedEventFile
						? 'Could not confirm card removal. Linked note and event were not deleted.'
						: 'Could not confirm card removal. Linked note was not deleted.',
				);
				return;
			}
			if (!cardRemoved || !cardWasPresent) {
				notice(
					targets.linkedEventFile
						? 'Failed to remove the card. Linked note and event were not deleted.'
						: 'Failed to remove the card. Linked note was not deleted.',
				);
				return;
			}

			if (targets.linkedEventFile && calendar) {
				try {
					await calendar.deleteEvent(buildEventLocation(targets.linkedEventFile), {
						skipLinkedCardCleanup: true,
					});
				} catch (error) {
					console.error('Failed to delete linked event', error);
					notice(
						'Card removed, but failed to delete the linked event. The linked note was not deleted.',
					);
					return;
				}
			}

			try {
				await app.fileManager.trashFile(targets.linkedCardFile);
			} catch (error) {
				console.error('Failed to delete linked note', error);
				notice(
					targets.linkedEventFile
						? 'Card and linked event were removed, but failed to delete the linked note.'
						: 'Card removed, but failed to delete the linked note.',
				);
			}
		},
		lockSet,
	);
}

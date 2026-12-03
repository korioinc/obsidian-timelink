import type { EventLocation } from '../../shared/event/types';
import {
	removeFrontmatterKey,
	setFrontmatterValue,
	TIMELINK_CARD_KEY,
	TIMELINK_EVENT_KEY,
} from '../../shared/frontmatter/file-frontmatter';
import { KANBAN_BOARD_COLOR_KEY } from '../../shared/frontmatter/kanban-frontmatter';
import {
	extractFrontmatterBody,
	parseFrontmatterValue,
} from '../../shared/frontmatter/markdown-frontmatter';
import { normalizeHexColor } from '../../shared/utils/normalize-hex-color';
import { sanitizeWikiLinkAlias } from '../../shared/utils/wiki-link';
import type { KanbanBoard } from '../types';
import { findCardById } from './board-operations';
import {
	buildCardActionLockKey,
	type CardActionCalendar,
	type CardActionContext,
	runWithCardActionLock,
} from './card-actions';
import {
	cardFileHasEventLink,
	ensureCardTextFile,
	isSameTFileKind,
	resolveCardDisplayTitle,
	resolveLinkedCardFile,
	splitCardTitle,
} from './card-link-resolver';
import type { TFile } from 'obsidian';

type FrontmatterPropertySnapshot = {
	captured: boolean;
	present: boolean;
	value: unknown;
};

type PreparedEventCard = {
	board: KanbanBoard;
	calendar: CardActionCalendar;
	cardFile: TFile;
};

const deleteIncompleteEvent = async (
	calendar: CardActionCalendar,
	location: EventLocation,
): Promise<boolean> => {
	try {
		await calendar.deleteEvent(location, { skipLinkedCardCleanup: true });
		return true;
	} catch (error) {
		console.error('Failed to remove incomplete event created from card', error);
		return false;
	}
};

const noticeEventCreationRollback = (
	context: CardActionContext,
	eventRemoved: boolean,
	eventPath: string,
): void => {
	context.notice(
		eventRemoved
			? 'Failed to create event from card. The incomplete event was removed; the card note was kept for retry.'
			: `Event creation was incomplete. The event remains at ${eventPath}; remove or repair it before retrying.`,
	);
};

const setFrontmatterValueWithSnapshot = async (
	context: CardActionContext,
	file: TFile,
	key: string,
	value: unknown,
	snapshot: FrontmatterPropertySnapshot,
): Promise<void> => {
	await context.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
		snapshot.captured = true;
		snapshot.present = Object.prototype.hasOwnProperty.call(frontmatter, key);
		snapshot.value = frontmatter[key];
		frontmatter[key] = value;
	});
};

const restoreFrontmatterSnapshot = async (
	context: CardActionContext,
	file: TFile,
	key: string,
	snapshot: FrontmatterPropertySnapshot,
): Promise<void> => {
	if (!snapshot.captured) return;
	if (snapshot.present) {
		await setFrontmatterValue(context.app, file, key, snapshot.value);
		return;
	}
	await removeFrontmatterKey(context.app, file, key);
};

const prepareEventCard = async (
	context: CardActionContext,
	cardId: string,
): Promise<PreparedEventCard | null> => {
	if (!context.calendar) {
		context.notice('Calendar is not ready.');
		return null;
	}
	const board = context.board;
	if (!board) return null;
	const card = findCardById(board, cardId);
	if (!card) return null;
	const title = card.title.trim();
	if (!title) return null;
	const { titleLine } = splitCardTitle(title);
	if (!titleLine) return null;

	const linkedCardFile = resolveLinkedCardFile(context.app, context.file.path, title);
	let cardFile: TFile;
	try {
		cardFile =
			linkedCardFile ?? (await ensureCardTextFile(context.app, context.file.path, titleLine));
	} catch (error) {
		console.error('Failed to prepare card note for event creation', error);
		context.notice('Failed to prepare the card note for event creation.');
		return null;
	}

	if (!linkedCardFile) {
		const displayTitle = sanitizeWikiLinkAlias(
			resolveCardDisplayTitle(titleLine, cardFile.basename),
		);
		const cardTitleLink = displayTitle
			? `[[${cardFile.path}|${displayTitle}]]`
			: `[[${cardFile.path}]]`;
		try {
			await context.updateCardTitleWithLink(cardId, cardTitleLink, title);
		} catch (error) {
			console.error('Failed to link card note before event creation', error);
			context.notice(
				'Failed to prepare the card note for event creation. The card note was kept so you can retry.',
			);
			return null;
		}
	}

	if (cardFileHasEventLink(context.app, cardFile, TIMELINK_EVENT_KEY)) {
		context.notice('Card already links to an event.');
		return null;
	}
	if (linkedCardFile && typeof context.app.vault.read === 'function') {
		try {
			const markdown = await context.app.vault.read(cardFile);
			const body = extractFrontmatterBody(markdown);
			if (body && parseFrontmatterValue(body, TIMELINK_EVENT_KEY)) {
				context.notice('Card already links to an event.');
				return null;
			}
		} catch (error) {
			console.error('Failed to read card note before event creation', error);
		}
	}
	return { board, calendar: context.calendar, cardFile };
};

const createCardEvent = async (
	context: CardActionContext,
	prepared: PreparedEventCard,
): Promise<EventLocation | null> => {
	try {
		return await prepared.calendar.createEvent({
			title: prepared.cardFile.basename,
			allDay: true,
			date: context.getTodayDateKey(),
			color: normalizeHexColor(prepared.board.settings?.[KANBAN_BOARD_COLOR_KEY]) ?? undefined,
			creator: 'kanban',
		});
	} catch (error) {
		console.error('Failed to create event from card', error);
		context.notice('Failed to create event from card. The card note was kept so you can retry.');
		return null;
	}
};

const linkCreatedEvent = async (
	context: CardActionContext,
	prepared: PreparedEventCard,
	location: EventLocation,
	eventFile: TFile,
): Promise<boolean> => {
	const cardPropertyLink = `[[${prepared.cardFile.path}]]`;
	try {
		await setFrontmatterValue(context.app, eventFile, TIMELINK_CARD_KEY, cardPropertyLink);
	} catch (error) {
		console.error('Failed to link created event to card note', error);
		noticeEventCreationRollback(
			context,
			await deleteIncompleteEvent(prepared.calendar, location),
			location.file.path,
		);
		return false;
	}

	const cardEventSnapshot: FrontmatterPropertySnapshot = {
		captured: false,
		present: false,
		value: undefined,
	};
	try {
		await setFrontmatterValueWithSnapshot(
			context,
			prepared.cardFile,
			TIMELINK_EVENT_KEY,
			`[[${eventFile.path}]]`,
			cardEventSnapshot,
		);
		return true;
	} catch (error) {
		console.error('Failed to link card note to created event', error);
		try {
			await restoreFrontmatterSnapshot(
				context,
				prepared.cardFile,
				TIMELINK_EVENT_KEY,
				cardEventSnapshot,
			);
		} catch (rollbackError) {
			console.error('Failed to roll back partial card event link', rollbackError);
			context.notice(
				'Event creation was incomplete. Links may be partially saved, so the event and card note were kept for recovery.',
			);
			return false;
		}
		noticeEventCreationRollback(
			context,
			await deleteIncompleteEvent(prepared.calendar, location),
			location.file.path,
		);
		return false;
	}
};

export async function createEventFromCard(
	context: CardActionContext,
	cardId: string,
): Promise<void> {
	await runWithCardActionLock(
		buildCardActionLockKey(context.file.path, cardId),
		undefined,
		async () => {
			const prepared = await prepareEventCard(context, cardId);
			if (!prepared) return;
			const location = await createCardEvent(context, prepared);
			if (!location) return;
			const eventFile = context.app.vault.getAbstractFileByPath(location.file.path);
			if (!isSameTFileKind(eventFile, context.file)) {
				console.error('Created event location did not resolve to a file', location.file.path);
				noticeEventCreationRollback(
					context,
					await deleteIncompleteEvent(prepared.calendar, location),
					location.file.path,
				);
				return;
			}
			if (!(await linkCreatedEvent(context, prepared, location, eventFile))) return;
			context.notice('Event created from card.');
		},
		context.lockSet,
	);
}

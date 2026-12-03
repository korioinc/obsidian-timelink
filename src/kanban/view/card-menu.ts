import { TIMELINK_EVENT_KEY } from '../../shared/frontmatter/file-frontmatter';
import { requestConfirmationModal } from '../../shared/view/confirmation-modal';
import { runActionWithErrorNotice } from '../../shared/view/workspace-navigation';
import { resolveCardRemovalTargets } from '../services/card-link-resolver';
import type { RemoveCardOptions } from '../types';
import { showMenuAtEventOrAnchor } from './menu-position';
import { type App, Menu } from 'obsidian';

export function getDeleteLinkedNoteLabel(hasLinkedEvent: boolean): string {
	return hasLinkedEvent ? 'Also delete linked note and linked event' : 'Also delete linked note';
}

export type LaneMenuSummary = {
	id: string;
	title: string;
};

type CardMenuCallbacks = {
	onStartEdit: (cardId: string, title: string) => void;
	onCreateNoteFromCard: (cardId: string) => void;
	onCopyCardLink: (cardId: string) => void;
	onCreateEventFromCard: (cardId: string) => void;
	onRemoveCard: (cardId: string, options?: RemoveCardOptions) => Promise<void>;
	onMoveCard: (cardId: string, toLaneId: string, toIndex: number) => Promise<void>;
};

type ShowCardMenuParams = CardMenuCallbacks & {
	app: App;
	event: MouseEvent | KeyboardEvent;
	anchorEl: HTMLElement;
	sourcePath: string;
	cardId: string;
	title: string;
	laneId: string;
	cardIndex: number;
	laneCardCount: number;
	lanes: LaneMenuSummary[];
};

export function showCardMenu(params: ShowCardMenuParams): void {
	const {
		app,
		event,
		anchorEl,
		sourcePath,
		cardId,
		title,
		laneId,
		cardIndex,
		laneCardCount,
		lanes,
		onStartEdit,
		onCreateNoteFromCard,
		onCopyCardLink,
		onCreateEventFromCard,
		onRemoveCard,
		onMoveCard,
	} = params;
	event.preventDefault();
	event.stopPropagation();
	const menu = new Menu();
	menu.addItem((item) => {
		item.setTitle('Edit card').onClick(() => {
			onStartEdit(cardId, title);
		});
	});
	menu.addItem((item) => {
		item.setTitle('New note from card').onClick(() => {
			onCreateNoteFromCard(cardId);
		});
	});
	menu.addItem((item) => {
		item.setTitle('Copy link to card').onClick(() => {
			onCopyCardLink(cardId);
		});
	});
	menu.addItem((item) => {
		item.setTitle('Create event from card').onClick(() => {
			onCreateEventFromCard(cardId);
		});
	});
	const canMoveUp = cardIndex > 0;
	const canMoveDown = cardIndex < laneCardCount - 1;
	const otherLanes = lanes.filter((lane) => lane.id !== laneId);
	if (canMoveUp || canMoveDown || otherLanes.length > 0) {
		menu.addSeparator();
		if (canMoveUp) {
			menu.addItem((item) => {
				item.setTitle('Move card up').onClick(() => {
					void onMoveCard(cardId, laneId, cardIndex - 1);
				});
			});
		}
		if (canMoveDown) {
			menu.addItem((item) => {
				item.setTitle('Move card down').onClick(() => {
					void onMoveCard(cardId, laneId, cardIndex + 1);
				});
			});
		}
		for (const destination of otherLanes) {
			menu.addItem((item) => {
				item.setTitle(`Move to ${destination.title}`).onClick(() => {
					void onMoveCard(cardId, destination.id, Infinity);
				});
			});
		}
	}
	menu.addSeparator();
	menu.addItem((item) => {
		item.setTitle('Delete card').onClick(() => {
			void runActionWithErrorNotice(
				'Failed to delete kanban card',
				'Failed to delete card.',
				async () => {
					const targets = resolveCardRemovalTargets(app, sourcePath, title, TIMELINK_EVENT_KEY);
					const approval = await requestConfirmationModal(app, {
						message: 'Delete this card?',
						toggleLabel: targets.linkedCardFile
							? getDeleteLinkedNoteLabel(Boolean(targets.linkedEventFile))
							: undefined,
					});
					if (!approval.approved) return;
					await onRemoveCard(cardId, { deleteLinkedNote: approval.toggleValue });
				},
			);
		});
	});
	showMenuAtEventOrAnchor(menu, event, anchorEl);
}

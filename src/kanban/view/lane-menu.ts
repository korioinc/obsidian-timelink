import { requestConfirmationModal } from '../../shared/view/confirmation-modal';
import { showMenuAtEventOrAnchor } from './menu-position';
import { type App, Menu } from 'obsidian';

export function buildReorderedLaneIds(
	laneIds: string[],
	laneId: string,
	direction: 'prev' | 'next',
): string[] | null {
	const index = laneIds.indexOf(laneId);
	if (index === -1) return null;
	const targetIndex = direction === 'prev' ? index - 1 : index + 1;
	if (targetIndex < 0 || targetIndex >= laneIds.length) return null;
	const nextOrder = [...laneIds];
	const current = nextOrder[index];
	const neighbor = nextOrder[targetIndex];
	if (current === undefined || neighbor === undefined) return null;
	nextOrder[index] = neighbor;
	nextOrder[targetIndex] = current;
	return nextOrder;
}

export async function confirmAndRemoveLane(
	app: App,
	laneId: string,
	laneTitle: string,
	onRemoveLane: (laneId: string) => Promise<void>,
): Promise<void> {
	const { approved } = await requestConfirmationModal(app, {
		message: `Remove list "${laneTitle}"?`,
	});
	if (!approved) return;
	await onRemoveLane(laneId);
}

type ShowLaneMenuParams = {
	app: App;
	event: MouseEvent | KeyboardEvent;
	anchorEl: HTMLElement;
	laneId: string;
	laneTitle: string;
	laneIds: string[];
	isListView: boolean;
	onStartEditTitle: () => void;
	onReorderLanes: (order: string[]) => Promise<void>;
	onRemoveLane: (laneId: string) => Promise<void>;
};

export function showLaneMenu(params: ShowLaneMenuParams): void {
	const {
		app,
		event,
		anchorEl,
		laneId,
		laneTitle,
		laneIds,
		isListView,
		onStartEditTitle,
		onReorderLanes,
		onRemoveLane,
	} = params;
	event.preventDefault();
	event.stopPropagation();

	const menu = new Menu();
	menu.addItem((item) => {
		item.setTitle('Rename list').onClick(() => {
			onStartEditTitle();
		});
	});

	const prevOrder = buildReorderedLaneIds(laneIds, laneId, 'prev');
	const nextOrder = buildReorderedLaneIds(laneIds, laneId, 'next');
	if (prevOrder) {
		menu.addItem((item) => {
			item.setTitle(isListView ? 'Move list up' : 'Move list left').onClick(() => {
				void onReorderLanes(prevOrder);
			});
		});
	}
	if (nextOrder) {
		menu.addItem((item) => {
			item.setTitle(isListView ? 'Move list down' : 'Move list right').onClick(() => {
				void onReorderLanes(nextOrder);
			});
		});
	}

	menu.addSeparator();
	menu.addItem((item) => {
		item.setTitle('Delete list').onClick(() => {
			void confirmAndRemoveLane(app, laneId, laneTitle, onRemoveLane);
		});
	});

	showMenuAtEventOrAnchor(menu, event, anchorEl);
}

import { extractWikiLinkSubpath } from '../../shared/utils/wiki-link';
import type { DragLocation } from '@atlaskit/pragmatic-drag-and-drop/types';

export type CrossBoardCardMovePayload = {
	sourceBoardPath: string;
	cardId: string;
	fromLaneId: string;
	fromLaneTitle?: string;
	fromIndex: number;
	title: string;
	blockId?: string;
	checked?: boolean;
};

type ActiveCardDrag = CrossBoardCardMovePayload & {
	handled: boolean;
};

type DraggableFile = {
	path: string;
	basename: string;
};

type DraggableApp = {
	dragManager?: { draggable?: unknown };
	fileManager: {
		generateMarkdownLink(
			file: DraggableFile,
			sourcePath: string,
			subpath: string,
			alias: string,
		): string;
	};
};

export type ObsidianDraggable =
	| { type: 'file'; file: DraggableFile }
	| { type: 'files'; files: DraggableFile[] }
	| { type: 'link'; linktext: string; file?: DraggableFile };

const CARD_REORDER_HYSTERESIS_PX = 6;
const INTERNAL_CARD_DRAG_MIME = 'application/x-timelink-card';
const INTERNAL_CARD_DRAG_TEXT_PREFIX = 'timelink-card:';

const createDragSessionToken = (): string => {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};

const DRAG_SESSION_TOKEN = createDragSessionToken();
let activeCardDrag: ActiveCardDrag | null = null;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isDraggableFile = (value: unknown): value is DraggableFile =>
	isPlainRecord(value) && typeof value.path === 'string' && typeof value.basename === 'string';

export function getObsidianDraggable(app: DraggableApp): ObsidianDraggable | null {
	const raw = app.dragManager?.draggable;
	if (!isPlainRecord(raw) || typeof raw.type !== 'string') return null;
	if (raw.type === 'file' && isDraggableFile(raw.file)) {
		return { type: 'file', file: raw.file };
	}
	if (raw.type === 'files' && Array.isArray(raw.files) && raw.files.every(isDraggableFile)) {
		return { type: 'files', files: raw.files };
	}
	if (raw.type === 'link' && typeof raw.linktext === 'string') {
		return isDraggableFile(raw.file)
			? { type: 'link', linktext: raw.linktext, file: raw.file }
			: { type: 'link', linktext: raw.linktext };
	}
	return null;
}

export function draggableToLinks(
	app: DraggableApp,
	sourcePath: string,
	draggable: ObsidianDraggable | null,
): string[] {
	if (!draggable) return [];
	if (draggable.type === 'file') {
		return [
			app.fileManager.generateMarkdownLink(draggable.file, sourcePath, '', draggable.file.basename),
		];
	}
	if (draggable.type === 'files') {
		return draggable.files.map((file) =>
			app.fileManager.generateMarkdownLink(file, sourcePath, '', file.basename),
		);
	}
	if (draggable.type === 'link') {
		if (draggable.file) {
			const subpath = extractWikiLinkSubpath(draggable.linktext);
			return [
				app.fileManager.generateMarkdownLink(
					draggable.file,
					sourcePath,
					subpath,
					draggable.file.basename,
				),
			];
		}
		return [`[[${draggable.linktext}]]`];
	}
	return [];
}

export function readOrderByDataAttr(container: HTMLElement, dataKey: string): string[] {
	return Array.from(container.children)
		.map((child) => (child as HTMLElement).dataset[dataKey])
		.filter((id): id is string => Boolean(id));
}

const CARD_BLOCK_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

const sanitizeDragBlockId = (blockId: unknown): string | undefined =>
	typeof blockId === 'string' && CARD_BLOCK_ID_PATTERN.test(blockId) ? blockId : undefined;

const normalizeCardDragPayload = (source: {
	sourceBoardPath: string;
	cardId: string;
	fromLaneId: string;
	fromLaneTitle?: unknown;
	fromIndex: number;
	title: string;
	blockId?: unknown;
	checked?: unknown;
}): CrossBoardCardMovePayload => ({
	sourceBoardPath: source.sourceBoardPath,
	cardId: source.cardId,
	fromLaneId: source.fromLaneId,
	...(typeof source.fromLaneTitle === 'string' ? { fromLaneTitle: source.fromLaneTitle } : {}),
	fromIndex: source.fromIndex,
	title: source.title,
	blockId: sanitizeDragBlockId(source.blockId),
	...(source.checked === true ? { checked: true } : {}),
});

export function parseCardDragPayload(
	dataTransfer: DataTransfer | null,
): CrossBoardCardMovePayload | null {
	if (!dataTransfer) return null;
	const raw =
		dataTransfer.getData(INTERNAL_CARD_DRAG_MIME) ||
		(() => {
			const fallback = dataTransfer.getData('text/plain');
			if (!fallback.startsWith(INTERNAL_CARD_DRAG_TEXT_PREFIX)) return '';
			return fallback.slice(INTERNAL_CARD_DRAG_TEXT_PREFIX.length);
		})();
	if (!raw) {
		const types = Array.from(dataTransfer.types ?? []);
		if (!types.includes(INTERNAL_CARD_DRAG_MIME) || !activeCardDrag) {
			return null;
		}
		return normalizeCardDragPayload(activeCardDrag);
	}
	try {
		const parsedValue: unknown = JSON.parse(raw);
		if (!isPlainRecord(parsedValue) || parsedValue.sessionToken !== DRAG_SESSION_TOKEN) {
			return null;
		}
		if (
			typeof parsedValue.sourceBoardPath === 'string' &&
			parsedValue.sourceBoardPath.length > 0 &&
			typeof parsedValue.cardId === 'string' &&
			parsedValue.cardId.length > 0 &&
			typeof parsedValue.fromLaneId === 'string' &&
			parsedValue.fromLaneId.length > 0 &&
			typeof parsedValue.fromIndex === 'number' &&
			Number.isInteger(parsedValue.fromIndex) &&
			parsedValue.fromIndex >= 0 &&
			typeof parsedValue.title === 'string'
		) {
			return normalizeCardDragPayload({
				sourceBoardPath: parsedValue.sourceBoardPath,
				cardId: parsedValue.cardId,
				fromLaneId: parsedValue.fromLaneId,
				fromLaneTitle: parsedValue.fromLaneTitle,
				fromIndex: parsedValue.fromIndex,
				title: parsedValue.title,
				blockId: parsedValue.blockId,
				checked: parsedValue.checked,
			});
		}
		return null;
	} catch {
		return null;
	}
}

export function setActiveCardDrag(payload: CrossBoardCardMovePayload): void {
	activeCardDrag = { ...payload, handled: false };
}

export function getActiveCardDrag(): (CrossBoardCardMovePayload & { handled: boolean }) | null {
	return activeCardDrag;
}

export function clearActiveCardDrag(): void {
	activeCardDrag = null;
}

export function markActiveCardDragHandled(payload: CrossBoardCardMovePayload): void {
	if (
		activeCardDrag &&
		activeCardDrag.sourceBoardPath === payload.sourceBoardPath &&
		activeCardDrag.cardId === payload.cardId &&
		activeCardDrag.fromLaneId === payload.fromLaneId
	) {
		activeCardDrag.handled = true;
	}
}

export function writeCardDragPayload(
	dataTransfer: DataTransfer,
	payload: CrossBoardCardMovePayload,
): void {
	const serialized = JSON.stringify({
		...payload,
		sessionToken: DRAG_SESSION_TOKEN,
	});
	dataTransfer.setData(INTERNAL_CARD_DRAG_MIME, serialized);
	dataTransfer.setData('text/plain', `${INTERNAL_CARD_DRAG_TEXT_PREFIX}${serialized}`);
	dataTransfer.effectAllowed = 'copyMove';
}

export function isActiveDropTarget(
	element: HTMLElement,
	targets: DragLocation['dropTargets'],
): boolean {
	return targets.some((record) => record.element === element);
}

export function moveDraggedCardByPointer(
	listEl: HTMLUListElement,
	draggedEl: HTMLLIElement,
	pointerY: number,
): void {
	let previous = draggedEl.previousElementSibling as HTMLLIElement | null;
	while (previous) {
		const rect = previous.getBoundingClientRect();
		const midpoint = rect.top + rect.height / 2;
		if (pointerY >= midpoint - CARD_REORDER_HYSTERESIS_PX) break;
		listEl.insertBefore(draggedEl, previous);
		previous = draggedEl.previousElementSibling as HTMLLIElement | null;
	}
	let next = draggedEl.nextElementSibling as HTMLLIElement | null;
	while (next) {
		const rect = next.getBoundingClientRect();
		const midpoint = rect.top + rect.height / 2;
		if (pointerY <= midpoint + CARD_REORDER_HYSTERESIS_PX) break;
		listEl.insertBefore(next, draggedEl);
		next = draggedEl.nextElementSibling as HTMLLIElement | null;
	}
}

export function getDropIndexFromPointer(listEl: HTMLUListElement, y: number): number {
	const cards = Array.from(listEl.querySelectorAll<HTMLLIElement>('li[data-card-id]'));
	for (const [i, cardEl] of cards.entries()) {
		const rect = cardEl.getBoundingClientRect();
		if (y < rect.top + rect.height / 2) return i;
	}
	return cards.length;
}

export function restoreOrder(
	container: HTMLElement,
	order: string[],
	dataAttr: string,
	lookupRoot: ParentNode = container,
): void {
	const doc = container.ownerDocument;
	const fragment = doc.createDocumentFragment();
	const elementById = new Map<string, HTMLElement>();
	const candidates =
		lookupRoot === container
			? Array.from(container.children).filter(
					(node): node is HTMLElement => typeof node.getAttribute === 'function',
				)
			: Array.from(lookupRoot.querySelectorAll<HTMLElement>(`[${dataAttr}]`));
	candidates.forEach((element) => {
		const id = element.getAttribute(dataAttr);
		if (!id) return;
		elementById.set(id, element);
	});
	order.forEach((id) => {
		const element = elementById.get(id);
		if (element) {
			fragment.appendChild(element);
		}
	});
	container.appendChild(fragment);
}

export function readCardOrderForList(container: HTMLElement): string[] {
	return readOrderByDataAttr(container, 'cardId');
}

export function reconcileBoardDomOrder(
	wrapper: HTMLElement,
	board: { lanes: Array<{ id: string; cards: Array<{ id: string }> }> },
): void {
	restoreOrder(
		wrapper,
		board.lanes.map((lane) => lane.id),
		'data-lane-id',
	);
	const listsByLaneId = new Map<string, HTMLUListElement>();
	wrapper.querySelectorAll<HTMLUListElement>('ul[data-lane-id]').forEach((listEl) => {
		const laneId = listEl.dataset.laneId;
		if (laneId) {
			listsByLaneId.set(laneId, listEl);
		}
	});
	for (const lane of board.lanes) {
		const listEl = listsByLaneId.get(lane.id);
		if (!listEl) continue;
		restoreOrder(
			listEl,
			lane.cards.map((card) => card.id),
			'data-card-id',
			wrapper,
		);
	}
}

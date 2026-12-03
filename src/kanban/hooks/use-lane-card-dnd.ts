import type { KanbanBoard } from '../types';
import {
	clearActiveCardDrag,
	getActiveCardDrag,
	getDropIndexFromPointer,
	markActiveCardDragHandled,
	moveDraggedCardByPointer,
	parseCardDragPayload,
	readCardOrderForList,
	restoreOrder,
	setActiveCardDrag,
	type CrossBoardCardMovePayload,
	writeCardDragPayload,
} from '../utils/card-dnd';
import type { TargetedDragEvent } from 'preact';
import { useCallback, useEffect, useRef } from 'preact/hooks';

type LaneCard = KanbanBoard['lanes'][number]['cards'][number];

type UseLaneCardDndParams = {
	laneId: string;
	laneTitle: string;
	sourcePath: string;
	listRef: { current: HTMLUListElement | null };
	wrapperRef: { current: HTMLDivElement | null };
	isInteractionLocked: boolean;
	onMoveCard: (cardId: string, laneId: string, index: number) => Promise<void>;
	onMoveCardFromOtherBoard: (
		payload: CrossBoardCardMovePayload,
		laneId: string,
		index: number,
	) => Promise<void>;
	onCardDragStart: () => void;
	onCardDragEnd: () => void;
};

export function useLaneCardDnd({
	laneId,
	laneTitle,
	sourcePath,
	listRef,
	wrapperRef,
	isInteractionLocked,
	onMoveCard,
	onMoveCardFromOtherBoard,
	onCardDragStart,
	onCardDragEnd,
}: UseLaneCardDndParams) {
	const cardOrderRef = useRef<{
		listEl: HTMLUListElement;
		order: string[];
		lookupRoot: ParentNode;
	} | null>(null);
	const draggedElementRef = useRef<HTMLLIElement | null>(null);
	const draggedCardIdRef = useRef<string | null>(null);
	const onCardDragEndRef = useRef(onCardDragEnd);
	onCardDragEndRef.current = onCardDragEnd;

	const finalizeCardDrag = useCallback(
		(targetCardId?: string | null) => {
			draggedElementRef.current?.classList.remove('opacity-40');
			draggedElementRef.current = null;
			const resolvedCardId = targetCardId ?? draggedCardIdRef.current;
			draggedCardIdRef.current = null;
			onCardDragEndRef.current();

			const activeDrag = getActiveCardDrag();
			if (
				activeDrag &&
				activeDrag.sourceBoardPath === sourcePath &&
				activeDrag.fromLaneId === laneId &&
				(!resolvedCardId || activeDrag.cardId === resolvedCardId)
			) {
				if (!activeDrag.handled && cardOrderRef.current) {
					restoreOrder(
						cardOrderRef.current.listEl,
						cardOrderRef.current.order,
						'data-card-id',
						cardOrderRef.current.lookupRoot,
					);
				}
				clearActiveCardDrag();
			}
			cardOrderRef.current = null;
		},
		[laneId, sourcePath],
	);
	const finalizeCardDragRef = useRef(finalizeCardDrag);
	finalizeCardDragRef.current = finalizeCardDrag;

	useEffect(() => {
		const targetWindow = listRef.current?.ownerDocument?.defaultView ?? window;
		const handleGlobalEnd = () => {
			if (!draggedCardIdRef.current) return;
			finalizeCardDragRef.current(draggedCardIdRef.current);
		};
		targetWindow.addEventListener('dragend', handleGlobalEnd);
		return () => {
			targetWindow.removeEventListener('dragend', handleGlobalEnd);
		};
	}, [listRef]);

	useEffect(
		() => () => {
			if (draggedCardIdRef.current) {
				finalizeCardDragRef.current(draggedCardIdRef.current);
			}
		},
		[],
	);

	const handleCardDragOver = (event: TargetedDragEvent<HTMLUListElement>) => {
		if (isInteractionLocked) return;
		const payload = parseCardDragPayload(event.dataTransfer);
		if (!payload) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = payload.sourceBoardPath === sourcePath ? 'move' : 'copy';
		}
		const listEl = listRef.current;
		if (!listEl || payload.sourceBoardPath !== sourcePath) {
			return;
		}
		const scope = wrapperRef.current ?? listEl;
		const draggedEl = Array.from(scope.querySelectorAll<HTMLLIElement>('li[data-card-id]')).find(
			(element) =>
				element.dataset.cardId === payload.cardId && element.dataset.laneId === payload.fromLaneId,
		);
		if (!draggedEl) return;
		if (draggedEl.parentElement !== listEl) {
			listEl.appendChild(draggedEl);
		}
		moveDraggedCardByPointer(listEl, draggedEl, event.clientY);
	};

	const handleCardDrop = (event: TargetedDragEvent<HTMLUListElement>) => {
		if (isInteractionLocked) return;
		const payload = parseCardDragPayload(event.dataTransfer);
		if (!payload) return;
		event.preventDefault();
		event.stopPropagation();
		const listEl = listRef.current;
		if (!listEl) return;
		const isSameBoard = payload.sourceBoardPath === sourcePath;
		const sameListIndex = isSameBoard ? readCardOrderForList(listEl).indexOf(payload.cardId) : -1;
		const index =
			sameListIndex >= 0 ? sameListIndex : getDropIndexFromPointer(listEl, event.clientY);
		markActiveCardDragHandled(payload);
		onCardDragEnd();
		if (isSameBoard) {
			if (payload.fromLaneId === laneId && payload.fromIndex === index) return;
			void onMoveCard(payload.cardId, laneId, index);
			return;
		}
		void onMoveCardFromOtherBoard(payload, laneId, index);
	};

	const handleCardDragStart = (
		event: TargetedDragEvent<HTMLLIElement>,
		card: LaneCard,
		index: number,
	) => {
		event.stopPropagation();
		if (isInteractionLocked) {
			event.preventDefault();
			return;
		}
		onCardDragStart();
		draggedElementRef.current = event.currentTarget;
		draggedCardIdRef.current = card.id;
		const listEl = listRef.current;
		if (listEl) {
			cardOrderRef.current = {
				listEl,
				order: readCardOrderForList(listEl),
				lookupRoot: wrapperRef.current ?? listEl,
			};
		}
		const payload: CrossBoardCardMovePayload = {
			sourceBoardPath: sourcePath,
			cardId: card.id,
			fromLaneId: laneId,
			fromLaneTitle: laneTitle,
			fromIndex: index,
			title: card.title,
			blockId: card.blockId,
			...(card.checked ? { checked: true } : {}),
		};
		setActiveCardDrag(payload);
		event.currentTarget.classList.add('opacity-40');
		if (event.dataTransfer) {
			writeCardDragPayload(event.dataTransfer, payload);
		}
	};

	const handleCardDragEnd = (event: TargetedDragEvent<HTMLLIElement>, cardId: string) => {
		event.stopPropagation();
		event.currentTarget.classList.remove('opacity-40');
		finalizeCardDrag(cardId);
	};

	return {
		handleCardDragOver,
		handleCardDrop,
		handleCardDragStart,
		handleCardDragEnd,
	};
}

import {
	draggableToLinks,
	getObsidianDraggable,
	isActiveDropTarget,
	readOrderByDataAttr,
	restoreOrder,
} from '../utils/card-dnd';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
	draggable,
	dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { preventUnhandled } from '@atlaskit/pragmatic-drag-and-drop/prevent-unhandled';
import type { App } from 'obsidian';
import { useEffect, useRef } from 'preact/hooks';

type ElementRef<T extends HTMLElement> = {
	current: T | null;
};

type LaneDragData = {
	type: 'lane';
	laneId: string;
	sourceBoardPath: string;
};

function isLaneDragData(data: Record<string, unknown>): data is LaneDragData {
	return (
		data.type === 'lane' &&
		typeof data.laneId === 'string' &&
		typeof data.sourceBoardPath === 'string'
	);
}

type UseLaneDndOptions = {
	wrapperRef: ElementRef<HTMLDivElement>;
	laneRef: ElementRef<HTMLDivElement>;
	dragHandleRef: ElementRef<HTMLDivElement>;
	laneId: string;
	sourcePath: string;
	isInteractionLocked: boolean;
	isListView: boolean;
	onReorderLanes: (order: string[]) => Promise<void>;
};

let preventUnhandledRefs = 0;
function acquirePreventUnhandled(): () => void {
	if (preventUnhandledRefs === 0) {
		preventUnhandled.start();
	}
	preventUnhandledRefs += 1;
	let released = false;
	return () => {
		if (released) return;
		released = true;
		preventUnhandledRefs = Math.max(0, preventUnhandledRefs - 1);
		if (preventUnhandledRefs === 0) {
			preventUnhandled.stop();
		}
	};
}

export function useLaneDnd({
	wrapperRef,
	laneRef,
	dragHandleRef,
	laneId,
	sourcePath,
	isInteractionLocked,
	isListView,
	onReorderLanes,
}: UseLaneDndOptions): void {
	const onReorderLanesRef = useRef(onReorderLanes);
	onReorderLanesRef.current = onReorderLanes;

	useEffect(() => {
		const wrapper = wrapperRef.current;
		const laneEl = laneRef.current;
		const handleEl = dragHandleRef.current;
		if (!wrapper || !laneEl || !handleEl) return;

		let laneOrder: string[] | null = null;
		let stopPreventUnhandled: (() => void) | null = null;

		const cleanup = combine(
			draggable({
				element: laneEl,
				dragHandle: handleEl,
				canDrag: ({ input }) => input.button === 0 && !isInteractionLocked,
				getInitialData: (): LaneDragData => ({
					type: 'lane',
					laneId,
					sourceBoardPath: sourcePath,
				}),
				onDragStart: () => {
					laneEl.classList.add('opacity-40');
					laneOrder = readOrderByDataAttr(wrapper, 'laneId');
					stopPreventUnhandled?.();
					stopPreventUnhandled = acquirePreventUnhandled();
				},
				onDrop: ({ location }) => {
					laneEl.classList.remove('opacity-40');
					stopPreventUnhandled?.();
					stopPreventUnhandled = null;
					const droppedInsideBoard = location.current.dropTargets.some((target) =>
						wrapper.contains(target.element),
					);
					if (!droppedInsideBoard && laneOrder) {
						restoreOrder(wrapper, laneOrder, 'data-lane-id');
					}
					laneOrder = null;
				},
			}),
			dropTargetForElements({
				element: laneEl,
				canDrop: ({ source }) =>
					isLaneDragData(source.data) && source.data.sourceBoardPath === sourcePath,
				onDrag: ({ source, location }) => {
					if (!isLaneDragData(source.data) || source.data.sourceBoardPath !== sourcePath) return;
					if (!isActiveDropTarget(laneEl, location.current.dropTargets)) return;
					const input = location.current.input;
					const draggedEl = source.element;
					if (!draggedEl || draggedEl === laneEl || !wrapper.contains(draggedEl)) return;
					const rect = laneEl.getBoundingClientRect();
					const insertBefore = isListView
						? input.clientY < rect.top + rect.height / 2
						: input.clientX < rect.left + rect.width / 2;
					const alreadyBefore = laneEl.previousSibling === draggedEl;
					const alreadyAfter = laneEl.nextSibling === draggedEl;
					if ((insertBefore && alreadyBefore) || (!insertBefore && alreadyAfter)) return;
					wrapper.insertBefore(draggedEl, insertBefore ? laneEl : laneEl.nextSibling);
				},
				onDrop: ({ source, location }) => {
					if (!isLaneDragData(source.data) || source.data.sourceBoardPath !== sourcePath) return;
					if (!isActiveDropTarget(laneEl, location.current.dropTargets)) return;
					const order = readOrderByDataAttr(wrapper, 'laneId');
					void onReorderLanesRef.current(order);
				},
			}),
		);

		return () => {
			laneEl.classList.remove('opacity-40');
			stopPreventUnhandled?.();
			stopPreventUnhandled = null;
			cleanup();
		};
	}, [dragHandleRef, isInteractionLocked, isListView, laneId, laneRef, sourcePath, wrapperRef]);
}

type UseObsidianLinkDropOptions = {
	app: App;
	sourcePath: string;
	laneId: string;
	laneRef: ElementRef<HTMLDivElement>;
	isInteractionLocked: boolean;
	onAddCard: (laneId: string, title: string) => Promise<void>;
};

const resolveDroppedObsidianLinks = ({
	app,
	sourcePath,
	isInteractionLocked,
}: Pick<UseObsidianLinkDropOptions, 'app' | 'sourcePath' | 'isInteractionLocked'>):
	| string[]
	| null => {
	if (isInteractionLocked) return null;
	const draggable = getObsidianDraggable(app);
	const links = draggableToLinks(app, sourcePath, draggable);
	return links.length > 0 ? links : null;
};

export function useObsidianLinkDrop({
	app,
	sourcePath,
	laneId,
	laneRef,
	isInteractionLocked,
	onAddCard,
}: UseObsidianLinkDropOptions): void {
	const onAddCardRef = useRef(onAddCard);
	onAddCardRef.current = onAddCard;

	useEffect(() => {
		const laneEl = laneRef.current;
		if (!laneEl) return;

		const handleDragOver = (event: DragEvent) => {
			const links = resolveDroppedObsidianLinks({ app, sourcePath, isInteractionLocked });
			if (!links) return;
			event.preventDefault();
			if (event.dataTransfer) {
				event.dataTransfer.dropEffect = 'copy';
			}
		};

		const handleDrop = (event: DragEvent) => {
			const links = resolveDroppedObsidianLinks({ app, sourcePath, isInteractionLocked });
			if (!links) return;
			event.preventDefault();
			event.stopPropagation();
			void (async () => {
				for (const link of links) {
					try {
						await onAddCardRef.current(laneId, link);
					} catch {
						// Errors are surfaced by onAddCard.
					}
				}
			})();
		};

		laneEl.addEventListener('dragover', handleDragOver);
		laneEl.addEventListener('drop', handleDrop);
		return () => {
			laneEl.removeEventListener('dragover', handleDragOver);
			laneEl.removeEventListener('drop', handleDrop);
		};
	}, [app, isInteractionLocked, laneId, laneRef, sourcePath]);
}

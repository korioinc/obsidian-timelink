import { CardTitleRenderer, type CardTitleMarkdownContext } from '../_components/CardTitleRenderer';
import { LaneColumn } from '../_components/LaneColumn';
import { AddLaneForm } from '../_components/LaneForm';
import type { KanbanBoard, KanbanRootActionHandlers } from '../types';
import { reconcileBoardDomOrder } from '../utils/card-dnd';
import { resolveAddLanePopoverStyle } from '../utils/popover-position';
import { type LaneMenuSummary } from './card-menu';
import { Fragment, h } from 'preact';
import { createPortal } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

type KanbanRootProps = KanbanRootActionHandlers & {
	markdownContext: CardTitleMarkdownContext;
	board: KanbanBoard | null;
	viewMode: 'board' | 'table' | 'list';
	showAddLaneForm: boolean;
	addLaneAnchorRect: DOMRect | null;
	addLaneAnchorEl: HTMLElement | null | undefined;
	cardHasEventById: Map<string, boolean>;
};

export function KanbanRoot({
	markdownContext,
	board,
	viewMode,
	showAddLaneForm,
	addLaneAnchorRect,
	addLaneAnchorEl,
	cardHasEventById,
	onCloseAddLaneForm,
	onAddLane,
	onCreateNoteFromCard,
	onCopyCardLink,
	onCreateEventFromCard,
	onRemoveLane,
	onReorderLanes,
	onAddCard,
	onUpdateLaneTitle,
	onRemoveCard,
	onUpdateCardTitle,
	onMoveCard,
	onMoveCardFromOtherBoard,
}: KanbanRootProps): h.JSX.Element {
	const wrapperRef = useRef<HTMLDivElement>(null);
	const boardRef = useRef<KanbanBoard | null>(board);
	boardRef.current = board;
	const [anchorRect, setAnchorRect] = useState<DOMRect | null>(addLaneAnchorRect ?? null);
	const [isCardDragging, setIsCardDragging] = useState(false);

	const handleMoveCardWithDomSync = useCallback(
		async (cardId: string, laneId: string, index: number) => {
			try {
				await onMoveCard(cardId, laneId, index);
			} finally {
				if (wrapperRef.current && boardRef.current) {
					reconcileBoardDomOrder(wrapperRef.current, boardRef.current);
				}
			}
		},
		[onMoveCard],
	);

	const handleReorderLanesWithDomSync = useCallback(
		async (order: string[]) => {
			try {
				await onReorderLanes(order);
			} finally {
				if (wrapperRef.current && boardRef.current) {
					reconcileBoardDomOrder(wrapperRef.current, boardRef.current);
				}
			}
		},
		[onReorderLanes],
	);

	const handleCardDragStart = useCallback(() => setIsCardDragging(true), []);
	const handleCardDragEnd = useCallback(() => setIsCardDragging(false), []);

	useEffect(() => {
		if (!showAddLaneForm) return;
		const rect = addLaneAnchorEl?.getBoundingClientRect();
		setAnchorRect(rect ?? addLaneAnchorRect ?? null);
	}, [showAddLaneForm, addLaneAnchorEl, addLaneAnchorRect]);

	if (!board) {
		return (
			<Fragment>
				<div className="p-4 text-sm">No board data available</div>
			</Fragment>
		);
	}

	const portalTarget =
		addLaneAnchorEl?.ownerDocument.body ??
		(typeof window === 'undefined'
			? null
			: (window.activeDocument?.body ?? window.document?.body ?? null));
	const ownerWindow =
		addLaneAnchorEl?.ownerDocument?.defaultView ??
		portalTarget?.ownerDocument?.defaultView ??
		(typeof window === 'undefined' ? null : window);
	const addLanePopoverStyle = resolveAddLanePopoverStyle(anchorRect, ownerWindow?.innerWidth ?? 0);
	const laneSummaries: LaneMenuSummary[] = board.lanes.map((lane) => ({
		id: lane.id,
		title: lane.title,
	}));
	const totalCards = board.lanes.reduce((count, lane) => count + lane.cards.length, 0);

	const renderLaneColumns = (layout: 'board' | 'list'): h.JSX.Element => (
		<div
			ref={wrapperRef}
			className={
				layout === 'board'
					? 'flex min-h-0 flex-1 flex-nowrap items-start gap-3 overflow-x-auto pb-3'
					: 'flex flex-col gap-3'
			}
		>
			{board.lanes.map((lane) => (
				<LaneColumn
					key={lane.id}
					markdownContext={markdownContext}
					lane={lane}
					laneSummaries={laneSummaries}
					wrapperRef={wrapperRef}
					layout={layout}
					onCreateNoteFromCard={onCreateNoteFromCard}
					onCopyCardLink={onCopyCardLink}
					onCreateEventFromCard={onCreateEventFromCard}
					onRemoveLane={onRemoveLane}
					onReorderLanes={handleReorderLanesWithDomSync}
					onUpdateLaneTitle={onUpdateLaneTitle}
					onAddCard={onAddCard}
					onRemoveCard={onRemoveCard}
					onUpdateCardTitle={onUpdateCardTitle}
					onMoveCard={handleMoveCardWithDomSync}
					onMoveCardFromOtherBoard={onMoveCardFromOtherBoard}
					cardHasEventById={cardHasEventById}
					isCardDragging={isCardDragging}
					onCardDragStart={handleCardDragStart}
					onCardDragEnd={handleCardDragEnd}
				/>
			))}
		</div>
	);

	return (
		<div
			className={`flex flex-col px-2 py-2 sm:px-4 sm:py-3 ${viewMode === 'board' ? 'h-full' : 'min-h-full'}`}
			onDragEndCapture={handleCardDragEnd}
			onDropCapture={handleCardDragEnd}
		>
			{showAddLaneForm &&
				portalTarget &&
				createPortal(
					<div className="fixed z-[1000]" style={addLanePopoverStyle}>
						<AddLaneForm
							onSubmit={onAddLane}
							onCancel={onCloseAddLaneForm}
							anchorEl={addLaneAnchorEl}
						/>
					</div>,
					portalTarget,
				)}
			{viewMode === 'board' && renderLaneColumns('board')}
			{viewMode === 'table' && (
				<div className="overflow-x-auto">
					<table className="w-full border-collapse text-sm">
						<thead>
							<tr className="text-left">
								<th className="border-b border-[var(--background-modifier-border)] px-3 py-2 text-xs font-semibold text-[color:var(--text-muted)]">
									Lane
								</th>
								<th className="border-b border-[var(--background-modifier-border)] px-3 py-2 text-xs font-semibold text-[color:var(--text-muted)]">
									Card
								</th>
								<th className="border-b border-[var(--background-modifier-border)] px-3 py-2 text-xs font-semibold text-[color:var(--text-muted)]">
									Index
								</th>
							</tr>
						</thead>
						<tbody>
							{board.lanes.flatMap((lane) =>
								lane.cards.map((card, index) => (
									<tr key={card.id} className="border-b border-[var(--background-modifier-border)]">
										<td className="px-3 py-2 align-top text-xs font-semibold text-[color:var(--text-normal)]">
											{lane.title}
										</td>
										<td className="px-3 py-2 align-top text-xs text-[color:var(--text-normal)]">
											<div className="flex items-center gap-1">
												{cardHasEventById.get(card.id) === true && (
													<span className="shrink-0 align-middle leading-none" aria-hidden="true">
														🗓️
													</span>
												)}
												<CardTitleRenderer title={card.title} markdownContext={markdownContext} />
											</div>
										</td>
										<td className="px-3 py-2 align-top text-xs text-[color:var(--text-muted)]">
											{index + 1}
										</td>
									</tr>
								)),
							)}
							{totalCards === 0 && (
								<tr>
									<td className="px-3 py-3 text-xs text-[color:var(--text-muted)]" colSpan={3}>
										No cards yet
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>
			)}
			{viewMode === 'list' && renderLaneColumns('list')}
		</div>
	);
}

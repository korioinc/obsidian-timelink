import { canMoveEvent } from '../../../shared/event/event-sync';
import { DEFAULT_EVENT_COLOR, normalizeEventColor } from '../../../shared/event/model-utils';
import type { AllDayEventBarInteractionHandlers, WeekEventPlacement } from '../../types';
import { AllDayEventContent } from '../common/AllDayEventContent';

type AllDayEventBarProps = AllDayEventBarInteractionHandlers & {
	placement: WeekEventPlacement;
	draggingId: string | null;
	allowResize?: boolean;
	marginClassName?: string;
};

const shouldRenderContent = (placement: WeekEventPlacement) => {
	if (placement.spanInWeek <= 1) return true;
	return placement.isSpanStart || placement.columnStart === 1;
};

const getEdgeRadiusClass = (placement: WeekEventPlacement) => {
	const hasLeftEdge = placement.isSpanStart;
	const hasRightEdge = placement.isSpanEnd;
	if (hasLeftEdge && hasRightEdge) return 'rounded-md';
	if (hasLeftEdge) return 'rounded-l-md';
	if (hasRightEdge) return 'rounded-r-md';
	return '';
};

export const AllDayEventBar = ({
	placement,
	draggingId,
	allowResize = true,
	onDragStart,
	onDragEnd,
	onEventClick,
	onResizeStart,
	onToggleCompleted,
	marginClassName = '',
}: AllDayEventBarProps) => {
	const eventColor = normalizeEventColor(placement.segment.event.color) ?? DEFAULT_EVENT_COLOR;
	const isSingleDay = placement.segment.span <= 1;
	const movable = canMoveEvent(placement.segment.event);
	const showResizeHandle = allowResize && movable && placement.isActualEnd;
	const edgeRadiusClass = getEdgeRadiusClass(placement);
	const renderContent = shouldRenderContent(placement);
	const opacityClassName =
		draggingId === placement.segment.id
			? 'opacity-0'
			: placement.segment.event.completed
				? 'opacity-60'
				: '';

	return (
		<div
			className={`group pointer-events-auto relative h-[20px] cursor-pointer self-start truncate border border-[var(--interactive-accent)] bg-[var(--interactive-accent)] py-0.5 text-[10px] leading-tight font-semibold text-[color:var(--text-on-accent)] sm:text-[11px] ${edgeRadiusClass} ${marginClassName} ${opacityClassName}`}
			draggable={movable}
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			onDragStart={(event) => onDragStart(event, placement.segment)}
			onDragEnd={onDragEnd}
			onClick={(event) => {
				event.stopPropagation();
				onEventClick(placement.segment);
			}}
			style={{
				gridRow: placement.weekRow + 1,
				gridColumn: `${placement.columnStart} / span ${placement.spanInWeek}`,
				borderColor: eventColor,
				backgroundColor: eventColor,
			}}
		>
			{renderContent ? (
				<AllDayEventContent
					segment={placement.segment}
					onToggleCompleted={onToggleCompleted}
					containerClassName="ml-1 inline-flex items-center gap-1"
				/>
			) : null}
			{showResizeHandle ? (
				<span
					className={`pointer-events-auto absolute top-0 right-0 h-full cursor-col-resize touch-none opacity-0 ${
						isSingleDay ? 'w-3' : 'w-2'
					} pointer-coarse:w-4`}
					title="Resize"
					onPointerDown={(event) => {
						if (event.isPrimary === false || event.button !== 0) return;
						event.stopPropagation();
						event.preventDefault();
						onResizeStart(placement.segment, event.pointerId, event.currentTarget);
					}}
				/>
			) : null}
		</div>
	);
};

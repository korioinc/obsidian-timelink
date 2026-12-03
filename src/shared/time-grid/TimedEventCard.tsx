import type { EventSegment, TimedDragAnchor, TimedEventPlacement } from '../event/types';
import type { TimedEventRenderEntry } from './timed-event-render-model';

export type TimedEventCardLayout = 'title-first' | 'time-first';

type TimedEventCardProps = {
	placement: TimedEventPlacement;
	visualTop: number;
	visualHeight: number;
	left: number;
	width: number;
	eventColor: string;
	isDraggingEvent: boolean;
	draggable: boolean;
	startLabel: string;
	endLabel: string;
	onEventClick: (segment: EventSegment) => void;
	onToggleCompleted: (segment: EventSegment) => void;
	onTimedResizeStart: (segment: EventSegment, event: PointerEvent) => void;
	onTimedEventDragStart: (
		event: DragEvent,
		segment: EventSegment,
		dragAnchor?: TimedDragAnchor,
	) => void;
	onTimedEventDragEnd: () => void;
	dragAnchor?: TimedDragAnchor;
	cardLayout?: TimedEventCardLayout;
};

const TIMED_EVENT_CHECKBOX_CLASS_NAME =
	'timelink-task-checkbox shrink-0 cursor-pointer accent-[var(--text-success)]';

const COMPACT_CARD_HEIGHT_THRESHOLD = 36;

export const isInputEventTarget = (target: EventTarget | null): boolean =>
	target !== null &&
	typeof target === 'object' &&
	'tagName' in target &&
	target.tagName === 'INPUT';

export const TimedEventCard = ({
	placement,
	visualTop,
	visualHeight,
	left,
	width,
	eventColor,
	isDraggingEvent,
	draggable,
	startLabel,
	endLabel,
	onEventClick,
	onToggleCompleted,
	onTimedResizeStart,
	onTimedEventDragStart,
	onTimedEventDragEnd,
	dragAnchor,
	cardLayout = 'title-first',
}: TimedEventCardProps) => {
	const isTimeFirst = cardLayout === 'time-first';
	const isCompact = visualHeight < COMPACT_CARD_HEIGHT_THRESHOLD;
	const isCompleted = Boolean(placement.segment.event.completed);

	const checkbox = placement.segment.event.taskEvent ? (
		<input
			type="checkbox"
			checked={isCompleted}
			className={TIMED_EVENT_CHECKBOX_CLASS_NAME}
			onPointerDown={(event) => event.stopPropagation()}
			onClick={(event) => event.stopPropagation()}
			onChange={(event) => {
				event.stopPropagation();
				onToggleCompleted(placement.segment);
			}}
		/>
	) : null;

	return (
		<div
			className={`group absolute z-20 cursor-pointer overflow-hidden rounded-md border text-[11px] font-semibold text-[color:var(--text-on-accent)] ${
				isCompleted ? 'opacity-60' : ''
			}`}
			style={{
				top: `${visualTop}px`,
				left: `calc(${left}% + 2px)`,
				width: `calc(${width}% - 4px)`,
				height: `${visualHeight}px`,
				backgroundColor: eventColor,
				borderColor: eventColor,
				opacity: isDraggingEvent ? 0 : undefined,
				pointerEvents: isDraggingEvent ? 'none' : undefined,
			}}
			draggable={draggable}
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			onDragStart={(event) => {
				event.stopPropagation();
				onTimedEventDragStart(event, placement.segment, dragAnchor);
			}}
			onDragEnd={(event) => {
				event.stopPropagation();
				onTimedEventDragEnd();
			}}
			onClick={(event) => {
				event.stopPropagation();
				if (isInputEventTarget(event.target)) return;
				onEventClick(placement.segment);
			}}
		>
			{isCompact ? (
				<div className="flex h-full items-center gap-1 px-1.5 leading-none">
					{checkbox}
					<span className={`min-w-0 flex-1 truncate ${isCompleted ? 'line-through' : ''}`}>
						{placement.segment.event.title}
					</span>
					<span className="shrink-0 text-[10px] opacity-90">{startLabel}</span>
				</div>
			) : (
				<>
					<div className={`flex items-center px-2 py-1 ${isTimeFirst ? 'gap-0.5' : 'gap-1'}`}>
						{checkbox}
						{isTimeFirst ? (
							<span className="text-[10px] opacity-90">
								{startLabel} - {endLabel}
							</span>
						) : (
							<span className={`truncate ${isCompleted ? 'line-through' : ''}`}>
								{placement.segment.event.title}
							</span>
						)}
					</div>
					{isTimeFirst ? (
						<div className="px-2 pb-1 leading-tight">
							<span
								className={`break-words whitespace-normal ${isCompleted ? 'line-through' : ''}`}
							>
								{placement.segment.event.title}
							</span>
						</div>
					) : (
						<div className="px-2 text-[10px] opacity-90">
							{startLabel} - {endLabel}
						</div>
					)}
				</>
			)}
			<span
				className={`absolute right-0 bottom-0 left-0 cursor-ns-resize touch-none ${
					isCompact ? 'h-1 pointer-coarse:h-2' : 'h-2 pointer-coarse:h-3'
				}`}
				onPointerDown={(event) => onTimedResizeStart(placement.segment, event)}
				title="Resize"
			/>
		</div>
	);
};

type RenderTimedEventCardNodeParams = {
	entry: TimedEventRenderEntry;
	onEventClick: (segment: EventSegment) => void;
	onToggleCompleted: (segment: EventSegment) => void;
	onTimedResizeStart: (segment: EventSegment, event: PointerEvent) => void;
	onTimedEventDragStart: (
		event: DragEvent,
		segment: EventSegment,
		dragAnchor?: TimedDragAnchor,
	) => void;
	onTimedEventDragEnd: () => void;
	dragAnchor?: TimedDragAnchor;
	cardLayout?: TimedEventCardLayout;
};

export const renderTimedEventCardNode = ({
	entry,
	onEventClick,
	onToggleCompleted,
	onTimedResizeStart,
	onTimedEventDragStart,
	onTimedEventDragEnd,
	dragAnchor,
	cardLayout,
}: RenderTimedEventCardNodeParams) => {
	const { placement, model } = entry;
	return (
		<TimedEventCard
			key={`timed-${placement.segment.id}-${model.dateKey}`}
			placement={placement}
			visualTop={model.visualTop}
			visualHeight={model.visualHeight}
			left={model.left}
			width={model.width}
			eventColor={model.eventColor}
			isDraggingEvent={model.isDraggingEvent}
			draggable={model.draggable}
			startLabel={model.startLabel}
			endLabel={model.endLabel}
			onEventClick={onEventClick}
			onToggleCompleted={onToggleCompleted}
			onTimedResizeStart={onTimedResizeStart}
			onTimedEventDragStart={onTimedEventDragStart}
			onTimedEventDragEnd={onTimedEventDragEnd}
			dragAnchor={dragAnchor}
			cardLayout={cardLayout}
		/>
	);
};

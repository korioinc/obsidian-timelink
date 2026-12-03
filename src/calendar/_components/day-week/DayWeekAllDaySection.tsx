import type { AllDayEventInteractionHandlers, EventSegment } from '../../types';
import { DragOverlay } from '../month/DragOverlay';
import { AllDayEventGrid } from './AllDayEventGrid';

type DayWeekAllDaySectionProps = AllDayEventInteractionHandlers & {
	cells: { key: string; date: Date }[];
	eventSegments: EventSegment[];
	now?: Date;
	anchorDateKey: string | null;
	isSelecting: boolean;
	draggingId: string | null;
	showTodayBorder?: boolean;
	dragRange: { start: string; end: string } | null;
	resizeRange: { start: string; end: string } | null;
	dragHoverIndex: number | null;
	indexByDateKey: Map<string, number>;
	draggingColor?: string;
	resizingColor?: string;
	selectionSpan: { columnStart: number; span: number } | null;
	onDragOverCapture: (event: DragEvent) => void;
	onDragEnterCapture: (event: DragEvent) => void;
	onDropCapture: (event: DragEvent) => void;
	gridRef: { current: HTMLDivElement | null };
};

export const DayWeekAllDaySection = ({
	cells,
	eventSegments,
	now,
	anchorDateKey,
	isSelecting,
	draggingId,
	showTodayBorder = false,
	onDateClick,
	onSelectionStart,
	onSelectionHover,
	onDragStart,
	onDragEnd,
	onEventClick,
	onResizeStart,
	onToggleCompleted,
	dragRange,
	resizeRange,
	dragHoverIndex,
	indexByDateKey,
	draggingColor,
	resizingColor,
	selectionSpan,
	onDragOverCapture,
	onDragEnterCapture,
	onDropCapture,
	gridRef,
}: DayWeekAllDaySectionProps) => {
	const columnCount = Math.max(1, cells.length);

	return (
		<div className="flex border-x border-[var(--background-modifier-border)]">
			<div className="flex w-[44px] shrink-0 items-center justify-center border-r border-[var(--background-modifier-border)] text-[10px] font-semibold tracking-[0.2em] text-[color:var(--text-muted)] uppercase sm:w-[56px]">
				<span className="text-center whitespace-pre-line">ALL{'\n'}DAY</span>
			</div>
			<div
				ref={gridRef}
				className="relative z-60 min-h-[72px] flex-1 border-t border-[var(--background-modifier-border)] bg-[var(--background-primary)] sm:min-h-[120px]"
				onDragOverCapture={onDragOverCapture}
				onDragEnterCapture={onDragEnterCapture}
				onDropCapture={onDropCapture}
			>
				<DragOverlay
					weekIndex={0}
					columnCount={columnCount}
					dragRange={dragRange}
					resizeRange={resizeRange}
					dragHoverIndex={dragHoverIndex}
					indexByDateKey={indexByDateKey}
					gridByIndex={cells}
					draggingColor={draggingColor}
					resizingColor={resizingColor}
					selectionSpan={selectionSpan}
				/>
				<div className="relative z-10 h-full min-h-0">
					<AllDayEventGrid
						cells={cells}
						columnCount={columnCount}
						weekStartIndex={0}
						weekEndIndex={columnCount - 1}
						eventSegments={eventSegments}
						now={now}
						anchorDateKey={anchorDateKey}
						isSelecting={isSelecting}
						draggingId={draggingId}
						showTodayBorder={showTodayBorder}
						onDateClick={onDateClick}
						onSelectionStart={onSelectionStart}
						onSelectionHover={onSelectionHover}
						onDragStart={onDragStart}
						onDragEnd={onDragEnd}
						onEventClick={onEventClick}
						onResizeStart={onResizeStart}
						onToggleCompleted={onToggleCompleted}
					/>
				</div>
			</div>
		</div>
	);
};

import { isSameDay } from '../../../shared/event/model-utils';
import type { EventSegment, WeekEventPlacement } from '../../types';
import type { AllDayEventInteractionHandlers } from '../../types';
import type { DayCellData } from '../../utils/date-grid';
import { EVENT_ROW_GAP, EVENT_ROW_HEIGHT } from '../../utils/month-calendar-utils';
import { getWeekEventLayout } from '../../utils/week-event-layout';
import { AllDayEventBar } from '../day-week/AllDayEventBar';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

type WeekCellData = DayCellData & { key: string };

type WeekCellProps = AllDayEventInteractionHandlers & {
	weekStartIndex: number;
	weekEndIndex: number;
	weekCells: WeekCellData[];
	eventSegments: EventSegment[];
	now?: Date;
	anchorDateKey: string | null;
	isSelecting: boolean;
	draggingId: string | null;
	onMoreClick: (dateKey: string) => void;
};

const DAY_EVENT_TOP_PADDING = 4;
const WEEK_DAY_KEYS = [0, 1, 2, 3, 4, 5, 6] as const;
const TODAY_BORDER_COLOR = 'color-mix(in srgb, var(--text-error) 78%, black)';
const PRESSED_CELL_BG = 'color-mix(in srgb, var(--interactive-accent) 16%, transparent)';
const TODAY_CELL_BG = 'color-mix(in srgb, var(--interactive-accent) 4%, transparent)';

export const getWeekGridRowLayout = (
	capacity: number,
	weekRowCount: number,
	hasOverflow: boolean,
): { gridTemplateRows: string; moreRowGridRow: number } => {
	if (!hasOverflow) {
		const visibleRowCount = Math.max(1, weekRowCount);
		return {
			gridTemplateRows: `repeat(${visibleRowCount}, ${EVENT_ROW_HEIGHT}px)`,
			moreRowGridRow: visibleRowCount,
		};
	}
	const eventRowCount = Math.max(0, capacity - 1);
	if (eventRowCount === 0) {
		return {
			gridTemplateRows: 'minmax(0, 1fr)',
			moreRowGridRow: 1,
		};
	}
	return {
		gridTemplateRows: `repeat(${eventRowCount}, ${EVENT_ROW_HEIGHT}px) minmax(0, 1fr)`,
		moreRowGridRow: eventRowCount + 1,
	};
};

type MonthMoreIndicatorProps = {
	hiddenCount: number;
	dateKey: string;
	gridRow: number;
	columnIndex: number;
	onMoreClick: (dateKey: string) => void;
};

export const MonthMoreIndicator = ({
	hiddenCount,
	dateKey,
	gridRow,
	columnIndex,
	onMoreClick,
}: MonthMoreIndicatorProps) => (
	<div
		className="pointer-events-none z-40 mx-0.5 flex h-full min-h-0 items-end px-0.5 pb-1 text-left sm:mx-1 sm:px-1"
		style={{
			gridRow,
			gridColumn: `${columnIndex + 1} / span 1`,
		}}
	>
		<span
			role="button"
			tabIndex={0}
			className="pointer-events-auto min-w-0 cursor-pointer truncate text-[10px] leading-tight font-semibold text-[color:var(--text-muted)] select-none hover:text-[color:var(--text-normal)] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)] sm:text-[11px]"
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			onClick={(event) => {
				event.stopPropagation();
				onMoreClick(dateKey);
			}}
			onKeyDown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					event.stopPropagation();
					onMoreClick(dateKey);
				}
			}}
		>
			+{hiddenCount} more
		</span>
	</div>
);

export const getMonthAllDayMarginClass = (placement: {
	isSpanStart: boolean;
	isSpanEnd: boolean;
}): string => {
	if (placement.isSpanStart && placement.isSpanEnd) return 'mx-1';
	if (placement.isSpanStart) return 'ml-1';
	if (placement.isSpanEnd) return 'mr-1';
	return '';
};

const useWeekCapacity = () => {
	const containerElRef = useRef<HTMLDivElement | null>(null);
	const eventsElRef = useRef<HTMLDivElement | null>(null);
	const [capacity, setCapacity] = useState(0);

	useEffect(() => {
		const containerEl = containerElRef.current;
		const eventsEl = eventsElRef.current;
		if (!containerEl || !eventsEl) return;

		const updateCapacity = () => {
			const containerRect = containerEl.getBoundingClientRect();
			const eventsRect = eventsEl.getBoundingClientRect();
			const availableHeight = Math.max(
				0,
				containerRect.bottom - eventsRect.top - DAY_EVENT_TOP_PADDING,
			);
			const next = Math.max(
				0,
				Math.floor((availableHeight + EVENT_ROW_GAP) / (EVENT_ROW_HEIGHT + EVENT_ROW_GAP)),
			);
			setCapacity((prev) => (prev === next ? prev : next));
		};

		updateCapacity();
		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(updateCapacity);
		observer.observe(containerEl);
		observer.observe(eventsEl);
		return () => observer.disconnect();
	}, []);

	return {
		containerRef: (el: HTMLDivElement | null) => {
			containerElRef.current = el;
		},
		eventsRef: (el: HTMLDivElement | null) => {
			eventsElRef.current = el;
		},
		capacity,
	};
};

export const WeekCell = ({
	weekStartIndex,
	weekEndIndex,
	weekCells,
	eventSegments,
	now,
	anchorDateKey,
	isSelecting,
	draggingId,
	onDateClick,
	onSelectionStart,
	onSelectionHover,
	onDragStart,
	onDragEnd,
	onEventClick,
	onResizeStart,
	onToggleCompleted,
	onMoreClick,
}: WeekCellProps) => {
	const referenceNow = now ?? new Date();
	const { containerRef, eventsRef, capacity } = useWeekCapacity();

	const fullLayout = useMemo(
		() => getWeekEventLayout(eventSegments, weekStartIndex, weekEndIndex, capacity),
		[capacity, eventSegments, weekEndIndex, weekStartIndex],
	);

	const hasOverflow =
		capacity <= 0
			? WEEK_DAY_KEYS.some((dayKey) => (fullLayout.hiddenCountsByDay[dayKey] ?? 0) > 0)
			: fullLayout.weekRowCount > capacity;

	const layout = useMemo(() => {
		if (!hasOverflow || capacity <= 0) {
			return fullLayout;
		}
		return getWeekEventLayout(eventSegments, weekStartIndex, weekEndIndex, capacity - 1);
	}, [capacity, eventSegments, fullLayout, hasOverflow, weekEndIndex, weekStartIndex]);

	const { gridTemplateRows, moreRowGridRow } = getWeekGridRowLayout(
		capacity,
		fullLayout.weekRowCount,
		hasOverflow,
	);
	const hiddenCountsByDay = layout.hiddenCountsByDay;

	const renderAllDayBars = (placements: WeekEventPlacement[], keyPrefix: 'multi' | 'single') =>
		placements.map((placement) => (
			<AllDayEventBar
				key={`${keyPrefix}-${placement.segment.id}-${placement.weekRow}-${placement.columnStart}`}
				placement={placement}
				draggingId={draggingId}
				onDragStart={onDragStart}
				onDragEnd={onDragEnd}
				onEventClick={onEventClick}
				onResizeStart={onResizeStart}
				onToggleCompleted={onToggleCompleted}
				marginClassName={getMonthAllDayMarginClass(placement)}
			/>
		));

	return (
		<div className="relative grid h-full min-h-0 grid-cols-7 gap-px" ref={containerRef}>
			{weekCells.map((cell) => {
				const pressed = isSelecting && anchorDateKey === cell.key;
				const today = isSameDay(cell.date, referenceNow);
				const backgroundColor = pressed ? PRESSED_CELL_BG : today ? TODAY_CELL_BG : undefined;
				const dayNumberClass = today
					? 'bg-[var(--interactive-accent)] text-[color:var(--text-on-accent)]'
					: cell.inMonth
						? 'bg-[var(--background-modifier-hover)] text-[color:var(--text-normal)]'
						: 'bg-transparent text-[color:var(--text-faint)] opacity-[0.35]';

				return (
					<div
						key={cell.key}
						data-date-key={cell.key}
						className="relative flex h-full min-h-0 flex-col overflow-hidden py-2"
						style={{
							...(backgroundColor ? { backgroundColor } : {}),
							border: today ? '1px dotted' : '0.5px solid',
							borderColor: today
								? TODAY_BORDER_COLOR
								: 'color-mix(in srgb, var(--background-modifier-border) 38%, transparent)',
						}}
						onClick={() => onDateClick(cell.key)}
						onPointerDown={(event) => onSelectionStart(cell.key, event)}
						onPointerEnter={() => onSelectionHover(cell.key)}
					>
						<div className="mx-0.5 flex items-center justify-start pb-0.5 pl-1 sm:mx-1 sm:pb-1 sm:pl-2">
							<div
								className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold sm:h-6 sm:w-6 sm:text-[11px] ${dayNumberClass}`}
							>
								{cell.date.getDate()}
							</div>
						</div>
					</div>
				);
			})}

			<div
				className="pointer-events-none absolute inset-x-0 top-8 bottom-0 z-20 sm:top-10"
				ref={eventsRef}
			>
				<div
					className="relative h-full w-full"
					style={{
						display: 'grid',
						gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
						gridTemplateRows,
						rowGap: EVENT_ROW_GAP,
						paddingTop: `${DAY_EVENT_TOP_PADDING}px`,
					}}
				>
					{renderAllDayBars(layout.multiDayPlacements, 'multi')}
					{renderAllDayBars(layout.singleDayPlacements, 'single')}
					{hasOverflow &&
						weekCells.map((cell, columnIndex) => {
							const dayKey = columnIndex as (typeof WEEK_DAY_KEYS)[number];
							const hiddenCount = hiddenCountsByDay[dayKey] ?? 0;
							if (hiddenCount <= 0) return null;
							return (
								<MonthMoreIndicator
									key={`more-${cell.key}`}
									hiddenCount={hiddenCount}
									dateKey={cell.key}
									gridRow={moreRowGridRow}
									columnIndex={columnIndex}
									onMoreClick={onMoreClick}
								/>
							);
						})}
				</div>
			</div>
		</div>
	);
};

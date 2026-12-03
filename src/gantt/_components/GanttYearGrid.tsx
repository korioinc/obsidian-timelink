import { GANTT_TODAY_HIGHLIGHT_STYLE } from '../constants';
import {
	getGanttColumnMetrics,
	resolveGanttColumnMetrics,
	resolveInitialGanttScrollLeft,
} from '../services/year-grid-layout';
import type { GanttDayCell, GanttMonthCell, GanttYearView } from '../types';
import { GanttEventRow } from './GanttEventRow';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

type GanttYearGridProps = {
	view: GanttYearView;
	onOpenBoard: (boardPath: string) => void | Promise<void>;
	scrollToTodayRequestKey: number;
};

const MonthHeaderCell = ({
	month,
	dayColumnWidth,
}: {
	month: GanttMonthCell;
	dayColumnWidth: number;
}) => (
	<div
		className="flex shrink-0 items-center justify-center border-r border-[var(--background-modifier-border)] px-2 py-2 text-xs font-semibold tracking-[0.08em] text-[color:var(--text-muted)] uppercase"
		style={{ width: `${month.dayCount * dayColumnWidth}px` }}
	>
		{month.label}
	</div>
);

const DayNumberCell = ({
	day,
	dayColumnWidth,
	isToday,
}: {
	day: GanttDayCell;
	dayColumnWidth: number;
	isToday: boolean;
}) => (
	<div
		className="flex shrink-0 items-center justify-center border-r border-[var(--background-modifier-border)] py-1 text-[11px] font-semibold text-[color:var(--text-normal)]"
		style={{
			width: `${dayColumnWidth}px`,
			backgroundColor: isToday ? GANTT_TODAY_HIGHLIGHT_STYLE : undefined,
		}}
	>
		{day.label}
	</div>
);

export const GanttYearGrid = ({
	view,
	onOpenBoard,
	scrollToTodayRequestKey,
}: GanttYearGridProps) => {
	const scrollContainerRef = useRef<HTMLDivElement | null>(null);
	const lastAutoScrolledYearRef = useRef<number | null>(null);
	const lastHandledScrollRequestKeyRef = useRef(0);
	const viewportWidthRef = useRef(0);
	const [isCompact, setIsCompact] = useState(false);
	const [hasMeasuredViewport, setHasMeasuredViewport] = useState(false);
	const [activeTooltipRowId, setActiveTooltipRowId] = useState<string | null>(null);

	const metrics = getGanttColumnMetrics(isCompact);
	const trackWidth = `${view.totalDays * metrics.dayColumnWidth}px`;

	useEffect(() => {
		setActiveTooltipRowId(null);
	}, [view.year]);

	const toggleTooltip = useCallback((rowId: string) => {
		setActiveTooltipRowId((prev) => (prev === rowId ? null : rowId));
	}, []);

	useEffect(() => {
		const container = scrollContainerRef.current;
		if (!container) return;
		const measureViewport = () => {
			const measuredWidth = container.clientWidth;
			if (measuredWidth <= 0) return;
			viewportWidthRef.current = measuredWidth;
			const nextIsCompact = resolveGanttColumnMetrics(measuredWidth).isCompact;
			setIsCompact((prev) => (prev === nextIsCompact ? prev : nextIsCompact));
			setHasMeasuredViewport((prev) => (prev ? prev : true));
		};

		measureViewport();
		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(measureViewport);
		observer.observe(container);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		if (!hasMeasuredViewport || view.todayDayIndex === null) return;
		const container = scrollContainerRef.current;
		if (!container) return;
		const measuredWidth = container.clientWidth || viewportWidthRef.current;
		if (measuredWidth <= 0) return;

		const shouldAutoScrollOnOpen = lastAutoScrolledYearRef.current !== view.year;
		const isNewScrollRequest =
			scrollToTodayRequestKey > 0 &&
			lastHandledScrollRequestKeyRef.current !== scrollToTodayRequestKey;
		if (!shouldAutoScrollOnOpen && !isNewScrollRequest) return;

		const activeMetrics = getGanttColumnMetrics(isCompact);
		container.scrollLeft = resolveInitialGanttScrollLeft({
			todayDayIndex: view.todayDayIndex,
			dayColumnWidth: activeMetrics.dayColumnWidth,
			labelColumnWidth: activeMetrics.labelColumnWidth,
			viewportWidth: measuredWidth,
			totalDays: view.totalDays,
		});
		lastAutoScrolledYearRef.current = view.year;
		if (scrollToTodayRequestKey > 0) {
			lastHandledScrollRequestKeyRef.current = scrollToTodayRequestKey;
		}
	}, [
		hasMeasuredViewport,
		isCompact,
		scrollToTodayRequestKey,
		view.todayDayIndex,
		view.totalDays,
		view.year,
	]);

	return (
		<div
			className="min-h-0 flex-1 overflow-auto"
			ref={scrollContainerRef}
			style={{ ['--gantt-track-width' as string]: trackWidth }}
			onClick={() => setActiveTooltipRowId(null)}
		>
			<div className="min-w-max">
				<div className="sticky top-0 z-30 bg-[var(--background-primary)]">
					<div className="flex border-b border-[var(--background-modifier-border)]">
						<div
							className="sticky left-0 z-30 shrink-0 border-r border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-2 py-2 text-xs font-semibold tracking-[0.08em] text-[color:var(--text-muted)] uppercase sm:px-4"
							style={{ width: `${metrics.labelColumnWidth}px` }}
						>
							Kanban boards
						</div>
						<div className="flex shrink-0" style={{ minWidth: trackWidth }}>
							{view.months.map((month) => (
								<MonthHeaderCell
									key={month.key}
									month={month}
									dayColumnWidth={metrics.dayColumnWidth}
								/>
							))}
						</div>
					</div>
					<div className="flex border-b border-[var(--background-modifier-border)]">
						<div
							className="sticky left-0 z-30 shrink-0 border-r border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-2 py-2 text-[11px] font-semibold tracking-[0.08em] text-[color:var(--text-muted)] uppercase sm:px-3"
							style={{ width: `${metrics.boardColumnWidth}px` }}
						>
							Board
						</div>
						<div
							className="sticky z-30 shrink-0 border-r border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-2 py-2 text-[11px] font-semibold tracking-[0.08em] text-[color:var(--text-muted)] uppercase sm:px-3"
							style={{
								left: `${metrics.boardColumnWidth}px`,
								width: `${metrics.taskColumnWidth}px`,
							}}
						>
							Task
						</div>
						<div className="flex shrink-0" style={{ minWidth: trackWidth }}>
							{view.dayCells.map((day, dayIndex) => (
								<DayNumberCell
									day={day}
									dayColumnWidth={metrics.dayColumnWidth}
									isToday={dayIndex === view.todayDayIndex}
									key={day.key}
								/>
							))}
						</div>
					</div>
				</div>
				{view.rows.map((row, rowIndex) => (
					<GanttEventRow
						key={row.id}
						onOpenBoard={onOpenBoard}
						row={row}
						rowIndex={rowIndex}
						totalDays={view.totalDays}
						todayDayIndex={view.todayDayIndex}
						metrics={metrics}
						isTooltipActive={activeTooltipRowId === row.id}
						onToggleTooltip={toggleTooltip}
					/>
				))}
			</div>
		</div>
	);
};

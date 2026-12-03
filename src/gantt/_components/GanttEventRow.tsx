import { GANTT_ROW_HEIGHT, GANTT_TODAY_HIGHLIGHT_STYLE } from '../constants';
import {
	type GanttColumnMetrics,
	resolveGanttTooltipPlacement,
	resolveTooltipHorizontalClass,
} from '../services/year-grid-layout';
import type { GanttBoardLabel, GanttDisplayRow } from '../types';

const trackBackgroundCache = new Map<number, { backgroundImage: string }>();

const getTrackBackground = (dayColumnWidth: number) => {
	let cached = trackBackgroundCache.get(dayColumnWidth);
	if (!cached) {
		cached = {
			backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${dayColumnWidth - 1}px, var(--background-modifier-border) ${dayColumnWidth - 1}px, var(--background-modifier-border) ${dayColumnWidth}px)`,
		};
		trackBackgroundCache.set(dayColumnWidth, cached);
	}
	return cached;
};

const BoardNameCell = ({
	board,
	boardColumnWidth,
	onOpenBoard,
}: {
	board: GanttBoardLabel | null;
	boardColumnWidth: number;
	onOpenBoard: (boardPath: string) => void | Promise<void>;
}) => (
	<div
		className="sticky left-0 z-20 shrink-0 border-r border-[var(--background-modifier-border)]"
		style={{
			width: `${boardColumnWidth}px`,
			minHeight: `${GANTT_ROW_HEIGHT}px`,
			backgroundColor: 'var(--background-primary)',
		}}
	>
		<div className="flex h-full items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
			{board ? (
				<>
					<span
						className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full border"
						style={{
							backgroundColor: board.kanbanColor ?? 'transparent',
							borderColor: board.kanbanColor ?? 'var(--text-faint)',
						}}
					/>
					<button
						type="button"
						className="timelink-text-link-btn min-w-0 truncate transition"
						onClick={(event) => {
							event.stopPropagation();
							void onOpenBoard(board.path);
						}}
					>
						{board.basename}
					</button>
				</>
			) : null}
		</div>
	</div>
);

const TaskNameCell = ({
	row,
	boardColumnWidth,
	taskColumnWidth,
}: {
	row: GanttDisplayRow;
	boardColumnWidth: number;
	taskColumnWidth: number;
}) => (
	<div
		className="sticky z-20 shrink-0 border-r border-[var(--background-modifier-border)]"
		style={{
			left: `${boardColumnWidth}px`,
			width: `${taskColumnWidth}px`,
			minHeight: `${GANTT_ROW_HEIGHT}px`,
			backgroundColor: 'var(--background-primary)',
		}}
	>
		<div className="flex h-full items-center px-2 text-xs text-[color:var(--text-normal)] sm:px-3 sm:text-sm">
			<div className="truncate">{row.title}</div>
		</div>
	</div>
);

export const GanttEventRow = ({
	row,
	rowIndex,
	totalDays,
	onOpenBoard,
	todayDayIndex,
	metrics,
	isTooltipActive,
	onToggleTooltip,
}: {
	row: GanttDisplayRow;
	rowIndex: number;
	totalDays: number;
	onOpenBoard: (boardPath: string) => void | Promise<void>;
	todayDayIndex: number | null;
	metrics: GanttColumnMetrics;
	isTooltipActive: boolean;
	onToggleTooltip: (rowId: string) => void;
}) => {
	const { boardColumnWidth, taskColumnWidth, dayColumnWidth } = metrics;
	const tooltipPlacement = resolveGanttTooltipPlacement(rowIndex);
	const tooltipPositionClass =
		tooltipPlacement === 'below' ? 'top-[calc(100%+6px)]' : 'bottom-[calc(100%+6px)]';
	const tooltipHorizontalClass = resolveTooltipHorizontalClass(
		row.startDayIndex,
		row.spanDays,
		totalDays,
	);
	const tooltipVisibilityClass = isTooltipActive
		? 'opacity-100'
		: 'opacity-0 group-hover:opacity-100';

	return (
		<div className="flex min-h-0 border-b border-[var(--background-modifier-border)]">
			<BoardNameCell
				board={row.boardLabel}
				boardColumnWidth={boardColumnWidth}
				onOpenBoard={onOpenBoard}
			/>
			<TaskNameCell
				row={row}
				boardColumnWidth={boardColumnWidth}
				taskColumnWidth={taskColumnWidth}
			/>
			<div
				className="relative shrink-0"
				style={{
					...getTrackBackground(dayColumnWidth),
					minWidth: 'var(--gantt-track-width)',
					height: `${GANTT_ROW_HEIGHT}px`,
				}}
			>
				{todayDayIndex !== null ? (
					<div
						className="absolute top-0 bottom-0"
						style={{
							left: `${todayDayIndex * dayColumnWidth}px`,
							width: `${dayColumnWidth}px`,
							backgroundColor: GANTT_TODAY_HIGHLIGHT_STYLE,
						}}
					/>
				) : null}
				<div
					role="button"
					tabIndex={0}
					aria-expanded={isTooltipActive}
					className="group absolute top-[6px] bottom-[6px] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
					style={{
						left: `${row.startDayIndex * dayColumnWidth}px`,
						width: `${row.spanDays * dayColumnWidth}px`,
					}}
					onClick={(event) => {
						event.stopPropagation();
						onToggleTooltip(row.id);
					}}
					onKeyDown={(event) => {
						if (event.key === 'Enter' || event.key === ' ') {
							event.preventDefault();
							event.stopPropagation();
							onToggleTooltip(row.id);
						} else if (event.key === 'Escape' && isTooltipActive) {
							event.preventDefault();
							event.stopPropagation();
							onToggleTooltip(row.id);
						}
					}}
				>
					<div
						className="h-full w-full rounded-md border opacity-90"
						style={{
							backgroundColor: row.color,
							borderColor: row.color,
						}}
					/>
					<div
						className={`pointer-events-none absolute z-50 max-w-[220px] rounded-md border border-[color:rgba(255,255,255,0.22)] bg-[color:rgba(16,18,24,0.96)] px-2 py-1 text-xs font-medium whitespace-nowrap text-white shadow-[0_10px_30px_rgba(0,0,0,0.45)] transition ${tooltipVisibilityClass} ${tooltipHorizontalClass} ${tooltipPositionClass}`}
					>
						<div className="truncate">{row.title}</div>
					</div>
				</div>
			</div>
		</div>
	);
};

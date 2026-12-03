import {
	GANTT_BOARD_COLUMN_WIDTH,
	GANTT_DAY_COLUMN_WIDTH,
	GANTT_LABEL_COLUMN_WIDTH,
	GANTT_TASK_COLUMN_WIDTH,
} from '../constants';

export const GANTT_COMPACT_BREAKPOINT_PX = 640;
export const GANTT_COMPACT_BOARD_COLUMN_WIDTH = 84;
export const GANTT_COMPACT_TASK_COLUMN_WIDTH = 112;
export const GANTT_COMPACT_DAY_COLUMN_WIDTH = 18;

export type GanttColumnMetrics = {
	boardColumnWidth: number;
	taskColumnWidth: number;
	labelColumnWidth: number;
	dayColumnWidth: number;
	isCompact: boolean;
};

const COMPACT_COLUMN_METRICS: GanttColumnMetrics = {
	boardColumnWidth: GANTT_COMPACT_BOARD_COLUMN_WIDTH,
	taskColumnWidth: GANTT_COMPACT_TASK_COLUMN_WIDTH,
	labelColumnWidth: GANTT_COMPACT_BOARD_COLUMN_WIDTH + GANTT_COMPACT_TASK_COLUMN_WIDTH,
	dayColumnWidth: GANTT_COMPACT_DAY_COLUMN_WIDTH,
	isCompact: true,
};

const DEFAULT_COLUMN_METRICS: GanttColumnMetrics = {
	boardColumnWidth: GANTT_BOARD_COLUMN_WIDTH,
	taskColumnWidth: GANTT_TASK_COLUMN_WIDTH,
	labelColumnWidth: GANTT_LABEL_COLUMN_WIDTH,
	dayColumnWidth: GANTT_DAY_COLUMN_WIDTH,
	isCompact: false,
};

export const getGanttColumnMetrics = (isCompact: boolean): GanttColumnMetrics =>
	isCompact ? COMPACT_COLUMN_METRICS : DEFAULT_COLUMN_METRICS;

export const resolveGanttColumnMetrics = (viewportWidth: number): GanttColumnMetrics =>
	getGanttColumnMetrics(viewportWidth > 0 && viewportWidth < GANTT_COMPACT_BREAKPOINT_PX);

type ResolveInitialGanttScrollLeftParams = {
	todayDayIndex: number | null;
	dayColumnWidth: number;
	labelColumnWidth: number;
	viewportWidth: number;
	totalDays: number;
	targetViewportRatio?: number;
};

export const resolveInitialGanttScrollLeft = ({
	todayDayIndex,
	dayColumnWidth,
	labelColumnWidth,
	viewportWidth,
	totalDays,
	targetViewportRatio = 0.35,
}: ResolveInitialGanttScrollLeftParams): number => {
	if (todayDayIndex === null || viewportWidth <= 0) return 0;
	const trackWidth = totalDays * dayColumnWidth;
	const trackViewportWidth = viewportWidth - labelColumnWidth;
	const maxScrollLeft = Math.max(0, labelColumnWidth + trackWidth - viewportWidth);
	if (trackViewportWidth <= 0) {
		const rawNarrow =
			labelColumnWidth + todayDayIndex * dayColumnWidth - viewportWidth * targetViewportRatio;
		return Math.max(0, Math.min(maxScrollLeft, Math.round(rawNarrow)));
	}
	const trackMaxScrollLeft = Math.max(0, trackWidth - trackViewportWidth);
	const targetOffset = trackViewportWidth * targetViewportRatio;
	const rawScrollLeft = todayDayIndex * dayColumnWidth - targetOffset;
	return Math.max(0, Math.min(trackMaxScrollLeft, Math.round(rawScrollLeft)));
};

export const resolveGanttTooltipPlacement = (rowIndex: number): 'above' | 'below' =>
	rowIndex === 0 ? 'below' : 'above';

export const resolveTooltipHorizontalClass = (
	startDayIndex: number,
	spanDays: number,
	totalDays: number,
): string => {
	const endDayIndex = startDayIndex + spanDays - 1;
	if (startDayIndex <= 3) return 'left-0 translate-x-0';
	if (endDayIndex >= totalDays - 4) return 'right-0 left-auto translate-x-0';
	return 'left-1/2 -translate-x-1/2';
};

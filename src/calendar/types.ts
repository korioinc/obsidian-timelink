import type { EventDayViewProps, EventSegment } from '../shared/event/types';
import type { SingleColumnTimedViewProps } from '../shared/time-grid/SingleColumnTimedGrid';

export type {
	CalendarEvent,
	CreateEventState,
	EventModalState,
	EventSegment,
	TimeSelectionRange,
	TimedEventPlacement,
} from '../shared/event/types';

export type CalendarViewProps = EventDayViewProps & {
	initialDate?: Date;
};

export type MonthCalendarProps = CalendarViewProps;

export type CalendarViewMode = 'month' | 'week' | 'day' | 'list';
export type DayWeekMode = 'day' | 'week';

export type CalendarHeaderView = {
	value: CalendarViewMode;
	label: string;
};

export type WeekDayKey = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type WeekEventPlacement = {
	segment: EventSegment;
	weekRow: number;
	columnStart: number;
	spanInWeek: number;
	isSpanStart: boolean;
	isSpanEnd: boolean;
	isActualEnd: boolean;
};

export type WeekEventLayout = {
	rowCapacity: number;
	weekRowCount: number;
	multiDayPlacements: WeekEventPlacement[];
	singleDayPlacements: WeekEventPlacement[];
	hiddenCountsByDay: Record<WeekDayKey, number>;
};

export type AllDayEventInteractionHandlers = {
	onDateClick: (dateKey: string) => void;
	onSelectionStart: (dateKey: string, event?: PointerEvent) => void;
	onSelectionHover: (dateKey: string) => void;
	onDragStart: (event: DragEvent, segment: EventSegment) => void;
	onDragEnd: () => void;
	onEventClick: (segment: EventSegment) => void;
	onResizeStart: (segment: EventSegment, pointerId?: number, target?: HTMLElement | null) => void;
	onToggleCompleted: (segment: EventSegment) => void;
};

export type AllDayEventBarInteractionHandlers = Pick<
	AllDayEventInteractionHandlers,
	'onDragStart' | 'onDragEnd' | 'onEventClick' | 'onResizeStart' | 'onToggleCompleted'
>;

export type WeekTimeGridProps = Omit<SingleColumnTimedViewProps, 'date'> & {
	weekCells: { date: Date }[];
	todayIndex: number;
};

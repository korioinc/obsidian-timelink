import type {
	EventDayViewProps,
	EventSegment,
	TimeSelectionRange,
	TimedEventPlacement,
} from '../shared/event/types';
import type { EventEntriesCalendar } from '../shared/hooks/use-event-entries-controller';
import type { App } from 'obsidian';

export type TimelineUIProps = {
	app: App;
	calendar: EventEntriesCalendar;
	onOpenNote: (path: string) => Promise<void> | void;
};

export type TimelineDayViewProps = EventDayViewProps & {
	currentDate: Date;
};

export type TimelineDayModel = {
	dayCell: { date: Date };
	dayKey: string;
	eventSegments: EventSegment[];
	unscheduledTasks: EventSegment[];
};

export type BuildTimelineTimedVisualModelParams = {
	eventSegments: EventSegment[];
	dayKey: string;
	dayDate: Date;
	timedResizing: EventSegment | null;
	timedResizeRange: TimeSelectionRange | null;
	now: Date;
	slotMinutes: number;
	slotHeight: number;
};

export type TimelineTimedVisualModel = {
	timedEventsForDay: TimedEventPlacement[];
	showNowIndicator: boolean;
	nowTop: number;
};

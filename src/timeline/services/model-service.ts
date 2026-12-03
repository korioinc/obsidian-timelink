import { isDateKeyInRange, resolveNormalizedEventDateRange } from '../../shared/event/date-range';
import { buildLocatedEventEntries } from '../../shared/event/located-event-entries';
import { formatDateKey, isSameDay, isTimedEvent, toMinutes } from '../../shared/event/model-utils';
import type { EditableEventResponse, EventSegment } from '../../shared/event/types';
import {
	buildTimedDayEntries,
	deriveNowIndicatorState,
} from '../../shared/time-grid/timed-events-grid';
import type {
	BuildTimelineTimedVisualModelParams,
	TimelineDayModel,
	TimelineTimedVisualModel,
} from '../types';

const buildTimelineEventSegmentsWithLocations = (
	events: EditableEventResponse[],
	dayKey: string,
): EventSegment[] => {
	const segments: EventSegment[] = [];
	buildLocatedEventEntries(events).forEach(({ id, event, location }) => {
		const range = resolveNormalizedEventDateRange(event);
		if (!range) return;
		if (!isDateKeyInRange(dayKey, range)) {
			return;
		}
		segments.push({
			id,
			event: { ...event, id },
			location,
			start: dayKey,
			end: dayKey,
			span: 1,
			startIndex: 0,
			endIndex: 0,
		});
	});
	segments.sort((left, right) => {
		const leftMinutes = toMinutes(left.event.startTime);
		const rightMinutes = toMinutes(right.event.startTime);
		if (leftMinutes !== null || rightMinutes !== null) {
			if (leftMinutes === null) return 1;
			if (rightMinutes === null) return -1;
			if (leftMinutes !== rightMinutes) return leftMinutes - rightMinutes;
		}
		return left.event.title.localeCompare(right.event.title);
	});
	return segments;
};

export const buildTimelineHeaderTitle = (date: Date, now = new Date()): string =>
	`${isSameDay(date, now) ? '🟢 ' : ''}${formatDateKey(date)}`;

export const buildTimelineDayModel = (
	events: EditableEventResponse[],
	currentDate: Date,
): TimelineDayModel => {
	const dayCell = {
		date: new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()),
	};
	const dayKey = formatDateKey(dayCell.date);
	const eventSegments = buildTimelineEventSegmentsWithLocations(events, dayKey);
	const unscheduledTasks = eventSegments.filter((segment) => !isTimedEvent(segment.event));

	return {
		dayCell,
		dayKey,
		eventSegments,
		unscheduledTasks,
	};
};

export const buildTimelineTimedVisualModel = ({
	eventSegments,
	dayKey,
	dayDate,
	timedResizing,
	timedResizeRange,
	now,
	slotMinutes,
	slotHeight,
}: BuildTimelineTimedVisualModelParams): TimelineTimedVisualModel => {
	const timedEventsForDay = buildTimedDayEntries({
		segments: eventSegments,
		dayKey,
		dayOffset: 0,
		timedResizing,
		timedResizeRange,
	});
	const { showNowIndicator, nowTop } = deriveNowIndicatorState({
		dates: [dayDate],
		now,
		slotMinutes,
		slotHeight,
	});

	return {
		timedEventsForDay,
		showNowIndicator,
		nowTop,
	};
};

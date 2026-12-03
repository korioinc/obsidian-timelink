import { normalizeHexColor } from '../utils/normalize-hex-color';
import { isValidDateKey } from './model-utils';
import type { CalendarEvent } from './types';

export const parseEventCreator = (value: unknown): CalendarEvent['creator'] =>
	value === 'kanban' || value === 'calendar' || value === 'timeline' ? value : undefined;

export const toEventFromFrontmatter = (
	frontmatter: Partial<CalendarEvent> & Record<string, unknown>,
	fallbackTitle: string,
): CalendarEvent => {
	const title =
		typeof frontmatter.title === 'string' && frontmatter.title.trim()
			? frontmatter.title
			: fallbackTitle;
	const allDay = typeof frontmatter.allDay === 'boolean' ? frontmatter.allDay : false;
	return {
		...frontmatter,
		title,
		allDay,
		id:
			typeof frontmatter.id === 'string' && frontmatter.id.trim()
				? frontmatter.id.trim()
				: undefined,
		date: isValidDateKey(frontmatter.date) ? frontmatter.date : undefined,
		endDate: isValidDateKey(frontmatter.endDate) ? frontmatter.endDate : undefined,
		startDate: isValidDateKey(frontmatter.startDate) ? frontmatter.startDate : undefined,
		startTime: typeof frontmatter.startTime === 'string' ? frontmatter.startTime : undefined,
		endTime: typeof frontmatter.endTime === 'string' ? frontmatter.endTime : undefined,
		color: normalizeHexColor(frontmatter.color) ?? undefined,
		completed: typeof frontmatter.completed === 'boolean' ? frontmatter.completed : undefined,
		taskEvent: typeof frontmatter.taskEvent === 'boolean' ? frontmatter.taskEvent : undefined,
		creator: parseEventCreator(frontmatter.creator),
	};
};

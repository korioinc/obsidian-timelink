import type { CalendarEvent, EditableEventResponse, EventLocation } from './types';

export const canMoveEvent = (event: CalendarEvent): boolean => Boolean(event.date);

export const isSameEventLocation = (left: EventLocation, right: EventLocation): boolean =>
	left.file.path === right.file.path && left.lineNumber === right.lineNumber;

export const updateEventLocation = (
	events: EditableEventResponse[],
	previous: EventLocation,
	next: EventLocation,
): EditableEventResponse[] =>
	events.map<EditableEventResponse>(([event, location]) =>
		isSameEventLocation(location, previous) ? [event, next] : [event, location],
	);

/** Replaces only the entry currently matching `currentLocation` so relocated neighbors are preserved. */
export const updateEventEntry = (
	events: EditableEventResponse[],
	currentLocation: EventLocation,
	nextLocation: EventLocation,
	updatedEvent: EditableEventResponse[0],
): EditableEventResponse[] =>
	events.map<EditableEventResponse>(([event, location]) =>
		isSameEventLocation(location, currentLocation)
			? [updatedEvent, nextLocation]
			: [event, location],
	);

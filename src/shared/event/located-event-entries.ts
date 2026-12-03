import type { CalendarEvent, EditableEventResponse, EventLocation } from './types';

type LocatedEventEntry = {
	id: string;
	event: CalendarEvent & { id: string };
	location: EventLocation;
};

const toCanonicalLocationKey = (location: EventLocation): string =>
	location.lineNumber !== undefined
		? `${location.file.path}:${location.lineNumber}`
		: location.file.path;

export const buildLocatedEventEntries = (events: EditableEventResponse[]): LocatedEventEntry[] => {
	const usedIds = new Set<string>();
	return events.map(([event, location], index) => {
		const locationKey = toCanonicalLocationKey(location);
		const candidateId =
			event.id?.trim() ||
			locationKey ||
			`${event.title}-${event.date ?? event.startDate ?? 'event'}-${index}`;
		let id = candidateId;
		if (usedIds.has(id)) {
			id =
				locationKey && !usedIds.has(`${candidateId}@${locationKey}`)
					? `${candidateId}@${locationKey}`
					: `${candidateId}#${index}`;
		}
		usedIds.add(id);
		return {
			id,
			event: { ...event, id },
			location,
		};
	});
};

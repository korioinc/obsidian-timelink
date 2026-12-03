import { isSameEventLocation, updateEventEntry } from './event-sync';
import type {
	CalendarEvent,
	DeleteEventOptions,
	EditableEventResponse,
	EventLocation,
} from './types';

/** Narrow write port used by Kanban cards to create/delete backing calendar notes. */
export type CalendarEventMutationPort = {
	createEvent: (event: CalendarEvent, body?: string) => Promise<EventLocation>;
	deleteEvent: (
		location: EventLocation,
		options?: DeleteEventOptions,
	) => Promise<EventLocation | void>;
};

export type EventServiceCalendar = CalendarEventMutationPort & {
	getEvents: () => Promise<EditableEventResponse[]>;
	modifyEvent: (
		location: EventLocation,
		event: CalendarEvent,
		updateCacheWithLocation: (location: EventLocation) => void,
	) => Promise<void>;
};

type EventServiceSetEvents = (
	updater: (current: EditableEventResponse[]) => EditableEventResponse[],
) => void;

type EventModificationHandle = (() => boolean) & {
	transfer?: (nextLocation: EventLocation) => void;
	done?: () => void;
};

export type EventServiceDeps = {
	calendar: Pick<EventServiceCalendar, 'createEvent' | 'deleteEvent' | 'getEvents' | 'modifyEvent'>;
	setEvents: EventServiceSetEvents;
	scheduleReload: () => void;
	notice: (message: string) => void;
	updateLocation: (previous: EventLocation, next: EventLocation) => void;
	beginModification: (location: EventLocation) => EventModificationHandle;
};

const toLocationKey = (location: EventLocation): string =>
	`${location.file.path}:${location.lineNumber ?? ''}`;

export const createEventModificationGuard = (): EventServiceDeps['beginModification'] => {
	const activeTokenByPath = new Map<string, symbol>();
	return (location) => {
		let currentKey = toLocationKey(location);
		const token = Symbol(currentKey);
		activeTokenByPath.set(currentKey, token);

		const isCurrent: EventModificationHandle = () => activeTokenByPath.get(currentKey) === token;
		isCurrent.transfer = (nextLocation) => {
			const nextKey = toLocationKey(nextLocation);
			if (nextKey === currentKey) return;
			if (activeTokenByPath.get(currentKey) !== token) return;
			activeTokenByPath.delete(currentKey);
			currentKey = nextKey;
			activeTokenByPath.set(currentKey, token);
		};
		isCurrent.done = () => {
			if (activeTokenByPath.get(currentKey) === token) {
				activeTokenByPath.delete(currentKey);
			}
		};
		return isCurrent;
	};
};

type ModifyEventFlowOptions = {
	logMessage: string;
	noticeMessage: string;
	uncertainNoticeMessage: string;
};

const isEventStateUncertain = (error: unknown): boolean =>
	typeof error === 'object' &&
	error !== null &&
	'eventStateUncertain' in error &&
	(error as { eventStateUncertain?: unknown }).eventStateUncertain === true;

const runModifyEventFlow = async (
	deps: EventServiceDeps,
	next: EditableEventResponse,
	previous: EditableEventResponse,
	options: ModifyEventFlowOptions,
): Promise<boolean> => {
	let currentLocation = previous[1];
	const handle = deps.beginModification(previous[1]);
	deps.setEvents((current) => updateEventEntry(current, previous[1], previous[1], next[0]));
	try {
		await deps.calendar.modifyEvent(previous[1], next[0], (location) => {
			if (!handle()) return;
			const prevLocation = currentLocation;
			currentLocation = location;
			handle.transfer?.(location);
			deps.updateLocation(prevLocation, location);
		});
		if (handle()) {
			deps.setEvents((current) =>
				updateEventEntry(current, currentLocation, currentLocation, next[0]),
			);
		}
		return true;
	} catch (error) {
		if (!handle()) return false;
		if (isEventStateUncertain(error)) {
			console.error(options.logMessage, error);
			deps.notice(options.uncertainNoticeMessage);
			return false;
		}
		deps.setEvents((current) =>
			updateEventEntry(current, currentLocation, previous[1], previous[0]),
		);
		console.error(options.logMessage, error);
		deps.notice(options.noticeMessage);
		return false;
	} finally {
		handle.done?.();
		deps.scheduleReload();
	}
};

export const saveEventEntry = async (
	deps: EventServiceDeps,
	next: EditableEventResponse,
	previous: EditableEventResponse,
): Promise<boolean> => {
	return runModifyEventFlow(deps, next, previous, {
		logMessage: 'Failed to modify calendar event',
		noticeMessage: 'Failed to save the event.',
		uncertainNoticeMessage: 'The event may be partially saved. Reloading events.',
	});
};

export const moveEventEntry = async (
	deps: EventServiceDeps,
	next: EditableEventResponse,
	previous: EditableEventResponse,
): Promise<boolean> => {
	return runModifyEventFlow(deps, next, previous, {
		logMessage: 'Failed to move calendar event',
		noticeMessage: 'Failed to move the event.',
		uncertainNoticeMessage: 'The event may be partially moved. Reloading events.',
	});
};

export const deleteEventEntry = async (
	deps: EventServiceDeps,
	entry: EditableEventResponse,
	options?: DeleteEventOptions,
): Promise<boolean> => {
	const handle = deps.beginModification(entry[1]);
	let linkedCleanupFailed = false;
	try {
		const deletedLocation = await deps.calendar.deleteEvent(entry[1], {
			...options,
			onLinkedCardCleanupError: (error) => {
				linkedCleanupFailed = true;
				options?.onLinkedCardCleanupError?.(error);
			},
		});
		deps.setEvents((current) =>
			current.filter(
				([, location]) =>
					!isSameEventLocation(location, entry[1]) &&
					(!deletedLocation || !isSameEventLocation(location, deletedLocation)),
			),
		);
		if (linkedCleanupFailed) {
			deps.notice('Event deleted, but failed to clean up the linked card note.');
		}
		return true;
	} catch (error) {
		console.error('Failed to delete calendar event', error);
		deps.notice('Failed to delete the event.');
		return false;
	} finally {
		handle.done?.();
		deps.scheduleReload();
	}
};

export const createEventEntry = async (
	deps: EventServiceDeps,
	event: CalendarEvent,
	creator: CalendarEvent['creator'],
): Promise<boolean> => {
	try {
		const createdEvent: CalendarEvent = { ...event, creator };
		const location = await deps.calendar.createEvent(createdEvent);
		deps.setEvents((current) => {
			const withoutDuplicate = current.filter(
				([, existingLocation]) => !isSameEventLocation(existingLocation, location),
			);
			return [...withoutDuplicate, [createdEvent, location]];
		});
		return true;
	} catch (error) {
		console.error('Failed to create calendar event', error);
		deps.notice('Failed to create the event.');
		return false;
	} finally {
		deps.scheduleReload();
	}
};

import {
	createEventEntry,
	createEventModificationGuard,
	deleteEventEntry,
	moveEventEntry,
	saveEventEntry,
	type EventServiceDeps,
} from '../event/event-service';
import { updateEventLocation } from '../event/event-sync';
import type {
	CalendarEvent,
	DeleteEventOptions,
	EditableEventResponse,
	EventLocation,
} from '../event/types';
import { registerVaultPathRefresh } from '../vault/register-vault-refresh';
import { useVaultDataLoader } from './use-vault-data-loader';
import { Notice, type App } from 'obsidian';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';

export type EventEntriesCalendar = EventServiceDeps['calendar'] & {
	getDirectory: () => string;
	onDirectoryChange?: (listener: () => void) => () => void;
};

type UseEventEntriesControllerParams = {
	app: App;
	calendar: EventEntriesCalendar;
	creator: CalendarEvent['creator'];
	errorMessage?: string;
};

type UseEventEntriesControllerResult = {
	events: EditableEventResponse[];
	loadError: string | null;
	reload: () => Promise<void>;
	notice: (message: string) => void;
	handleSaveEvent: (
		next: EditableEventResponse,
		previous: EditableEventResponse,
	) => Promise<boolean>;
	handleDeleteEvent: (
		entry: EditableEventResponse,
		options?: DeleteEventOptions,
	) => Promise<boolean>;
	handleMoveEvent: (
		next: EditableEventResponse,
		previous: EditableEventResponse,
	) => Promise<boolean>;
	handleCreateEvent: (event: CalendarEvent) => Promise<boolean>;
};

export const useEventEntriesController = ({
	app,
	calendar,
	creator,
	errorMessage = 'Failed to load the calendar.',
}: UseEventEntriesControllerParams): UseEventEntriesControllerResult => {
	const [directory, setDirectory] = useState(() => calendar.getDirectory());
	const notice = useCallback((message: string) => {
		new Notice(message);
	}, []);

	useEffect(() => {
		setDirectory(calendar.getDirectory());
		return calendar.onDirectoryChange?.(() => {
			setDirectory(calendar.getDirectory());
		});
	}, [calendar]);

	const {
		data: events,
		setData: setEvents,
		loadError,
		scheduleReload,
		reload,
	} = useVaultDataLoader<EditableEventResponse[]>({
		load: () => calendar.getEvents(),
		subscribeRefresh: useCallback(
			(onScheduleReload) =>
				registerVaultPathRefresh(
					{ vault: app.vault, metadataCache: app.metadataCache },
					() => calendar.getDirectory(),
					onScheduleReload,
				),
			[app.metadataCache, app.vault, calendar],
		),
		initialData: [],
		errorMessage,
		errorLogLabel: 'Failed to load calendar events',
		reloadDeps: [calendar, directory],
	});

	const updateLocation = useCallback(
		(previous: EventLocation, next: EventLocation) => {
			setEvents((current) => updateEventLocation(current, previous, next));
		},
		[setEvents],
	);
	const beginModification = useMemo(() => createEventModificationGuard(), []);
	const eventServiceDeps = useMemo<EventServiceDeps>(
		() => ({
			calendar,
			setEvents,
			scheduleReload,
			notice,
			updateLocation,
			beginModification,
		}),
		[beginModification, calendar, notice, scheduleReload, setEvents, updateLocation],
	);

	const handleSaveEvent = useCallback(
		(next: EditableEventResponse, previous: EditableEventResponse) =>
			saveEventEntry(eventServiceDeps, next, previous),
		[eventServiceDeps],
	);

	const handleDeleteEvent = useCallback(
		(entry: EditableEventResponse, options?: DeleteEventOptions) =>
			deleteEventEntry(eventServiceDeps, entry, options),
		[eventServiceDeps],
	);

	const handleMoveEvent = useCallback(
		(next: EditableEventResponse, previous: EditableEventResponse) =>
			moveEventEntry(eventServiceDeps, next, previous),
		[eventServiceDeps],
	);

	const handleCreateEvent = useCallback(
		(event: CalendarEvent) => createEventEntry(eventServiceDeps, event, creator),
		[creator, eventServiceDeps],
	);

	return {
		events,
		loadError,
		reload,
		notice,
		handleSaveEvent,
		handleDeleteEvent,
		handleMoveEvent,
		handleCreateEvent,
	};
};

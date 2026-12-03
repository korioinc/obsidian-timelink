import { shiftDateByViewMode, type CalendarLikeViewMode } from '../event/model-utils';
import type { CalendarEvent } from '../event/types';
import {
	useEventEntriesController,
	type EventEntriesCalendar,
} from './use-event-entries-controller';
import { useMinuteTicker } from './use-minute-ticker';
import type { App } from 'obsidian';
import { useCallback, useState } from 'preact/hooks';

type UseDatedEventViewControllerParams = {
	app: App;
	calendar: EventEntriesCalendar;
	creator: CalendarEvent['creator'];
	viewMode: CalendarLikeViewMode;
	onOpenNote: (path: string) => Promise<void> | void;
	errorMessage?: string;
};

export const useDatedEventViewController = ({
	app,
	calendar,
	creator,
	viewMode,
	onOpenNote,
	errorMessage,
}: UseDatedEventViewControllerParams) => {
	const [currentDate, setCurrentDate] = useState(() => new Date());
	const now = useMinuteTicker();
	const {
		events,
		loadError,
		reload,
		notice,
		handleSaveEvent,
		handleDeleteEvent,
		handleMoveEvent,
		handleCreateEvent,
	} = useEventEntriesController({
		app,
		calendar,
		creator,
		errorMessage,
	});

	const handleOpenNote = useCallback(
		(path: string) => {
			Promise.resolve(onOpenNote(path)).catch((error: unknown) => {
				console.error('Failed to open the note', error);
				notice('Failed to open the note.');
			});
		},
		[notice, onOpenNote],
	);

	const handlePrev = useCallback(() => {
		setCurrentDate((previous) => shiftDateByViewMode(previous, viewMode, 'prev'));
	}, [viewMode]);

	const handleNext = useCallback(() => {
		setCurrentDate((previous) => shiftDateByViewMode(previous, viewMode, 'next'));
	}, [viewMode]);

	const handleToday = useCallback(() => {
		setCurrentDate(new Date());
	}, []);

	return {
		currentDate,
		now,
		events,
		loadError,
		reload,
		handleOpenNote,
		handlePrev,
		handleNext,
		handleToday,
		handleSaveEvent,
		handleDeleteEvent,
		handleMoveEvent,
		handleCreateEvent,
	};
};

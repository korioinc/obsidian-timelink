import { useVaultDataLoader } from '../../shared/hooks/use-vault-data-loader';
import { KANBAN_BOARD_MAX_DEPTH } from '../../shared/kanban/board-index';
import { collectGanttBoardSchedules } from '../services/collector-service';
import { buildGanttYearView } from '../services/model-service';
import { registerGanttDataRefresh } from '../services/refresh-service';
import type {
	GanttBoardSchedule,
	GanttCalendarDirectorySource,
	GanttPluginContext,
	GanttYearView,
} from '../types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

export const subscribeToGanttCalendarDirectory = (
	calendar: GanttCalendarDirectorySource,
	onDirectoryChange: (nextDirectory: string) => void,
): (() => void) => {
	onDirectoryChange(calendar.getDirectory());
	return calendar.onDirectoryChange(() => {
		onDirectoryChange(calendar.getDirectory());
	});
};

type UseGanttDataResult = {
	yearView: GanttYearView;
	year: number;
	isLoading: boolean;
	errorMessage: string | null;
	scrollToTodayRequestKey: number;
	goToPrevYear: () => void;
	goToNextYear: () => void;
	goToToday: () => void;
};

export const useGanttData = (plugin: GanttPluginContext): UseGanttDataResult => {
	const [calendarFolderPath, setCalendarFolderPath] = useState(() =>
		plugin.calendar.getDirectory(),
	);
	const [year, setYear] = useState(() => new Date().getFullYear());
	const [scrollToTodayRequestKey, setScrollToTodayRequestKey] = useState(0);
	const dependencyPathsRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		return subscribeToGanttCalendarDirectory(plugin.calendar, (nextDirectory) => {
			setCalendarFolderPath((previous) => (previous === nextDirectory ? previous : nextDirectory));
		});
	}, [plugin.calendar]);

	const load = useCallback(
		() =>
			collectGanttBoardSchedules({
				app: plugin.app,
				calendarFolderPath,
				maxDepth: KANBAN_BOARD_MAX_DEPTH,
			}),
		[calendarFolderPath, plugin.app],
	);

	const {
		data: schedules,
		isInitialLoading: isLoading,
		loadError: errorMessage,
	} = useVaultDataLoader<GanttBoardSchedule[]>({
		initialData: [],
		debounceMs: 250,
		load,
		reloadDeps: [load],
		errorMessage: 'Failed to load gantt schedules.',
		errorLogLabel: 'Failed to load gantt schedules',
		subscribeRefresh: useCallback(
			(scheduleReload) =>
				registerGanttDataRefresh({
					app: plugin.app,
					getCalendarFolderPath: () => calendarFolderPath,
					maxDepth: KANBAN_BOARD_MAX_DEPTH,
					getDependencyPaths: () => dependencyPathsRef.current,
					onReload: scheduleReload,
				}),
			[calendarFolderPath, plugin.app],
		),
	});

	useEffect(() => {
		const nextPaths = new Set<string>();
		schedules.forEach((board) => {
			nextPaths.add(board.path);
			board.dependencyPaths.forEach((path) => nextPaths.add(path));
		});
		dependencyPathsRef.current = nextPaths;
	}, [schedules]);

	const yearView = useMemo(() => buildGanttYearView(schedules, year), [schedules, year]);

	const goToPrevYear = useCallback(() => {
		setYear((prev) => prev - 1);
	}, []);

	const goToNextYear = useCallback(() => {
		setYear((prev) => prev + 1);
	}, []);

	const goToToday = useCallback(() => {
		setYear(new Date().getFullYear());
		setScrollToTodayRequestKey((prev) => prev + 1);
	}, []);

	return {
		yearView,
		year,
		isLoading,
		errorMessage,
		scrollToTodayRequestKey,
		goToPrevYear,
		goToNextYear,
		goToToday,
	};
};

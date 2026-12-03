import { useDebouncedReload } from './use-debounced-reload';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

type UseVaultDataLoaderParams<TData> = {
	load: () => Promise<TData>;
	subscribeRefresh: (scheduleReload: () => void) => (() => void) | void;
	initialData: TData;
	errorMessage: string;
	errorLogLabel: string;
	reloadDeps?: readonly unknown[];
	debounceMs?: number;
};

type UseVaultDataLoaderResult<TData> = {
	data: TData;
	setData: (updater: TData | ((current: TData) => TData)) => void;
	isInitialLoading: boolean;
	loadError: string | null;
	scheduleReload: () => void;
	reload: () => Promise<void>;
};

export const useVaultDataLoader = <TData>({
	load,
	subscribeRefresh,
	initialData,
	errorMessage,
	errorLogLabel,
	reloadDeps = [],
	debounceMs = 150,
}: UseVaultDataLoaderParams<TData>): UseVaultDataLoaderResult<TData> => {
	const [data, setData] = useState<TData>(initialData);
	const [isInitialLoading, setIsInitialLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const hasLoadedOnceRef = useRef(false);
	const requestVersionRef = useRef(0);
	const loadRef = useRef(load);
	loadRef.current = load;

	const reloadOnce = useCallback(async () => {
		const requestVersion = ++requestVersionRef.current;
		if (!hasLoadedOnceRef.current) {
			setIsInitialLoading(true);
		}
		setLoadError(null);
		try {
			const nextData = await loadRef.current();
			if (requestVersion !== requestVersionRef.current) return;
			hasLoadedOnceRef.current = true;
			setData(nextData);
		} catch (error) {
			if (requestVersion !== requestVersionRef.current) return;
			console.error(errorLogLabel, error);
			setLoadError(errorMessage);
		} finally {
			if (requestVersion === requestVersionRef.current) {
				setIsInitialLoading(false);
			}
		}
	}, [errorLogLabel, errorMessage]);

	const { run: reload, schedule: scheduleReload } = useDebouncedReload(reloadOnce, debounceMs);

	useEffect(() => {
		// Invalidate prior in-flight loads when query dependencies change, not on debounced schedules.
		requestVersionRef.current += 1;
		void reload();
	}, [reload, ...reloadDeps]);

	useEffect(
		() => () => {
			requestVersionRef.current += 1;
		},
		[],
	);

	useEffect(() => {
		return subscribeRefresh(scheduleReload);
	}, [scheduleReload, subscribeRefresh]);

	return {
		data,
		setData,
		isInitialLoading,
		loadError,
		scheduleReload,
		reload,
	};
};

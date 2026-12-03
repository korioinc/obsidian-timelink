import { useVaultDataLoader } from '../../shared/hooks/use-vault-data-loader';
import {
	KANBAN_BOARD_MAX_DEPTH,
	registerKanbanBoardRefresh,
	shouldRefreshKanbanBoardIndex,
} from '../../shared/kanban/board-index';
import { collectKanbanBoards } from '../services/model-service';
import type { KanbanListItem } from '../types';
import type { App } from 'obsidian';
import { useCallback, useEffect, useRef } from 'preact/hooks';

type UseKanbanListDataResult = {
	items: KanbanListItem[];
	isLoading: boolean;
	errorMessage: string | null;
	reload: () => Promise<void>;
};

export const useKanbanListData = (app: App): UseKanbanListDataResult => {
	const boardPathsRef = useRef<Set<string>>(new Set());

	const load = useCallback(() => collectKanbanBoards(app, KANBAN_BOARD_MAX_DEPTH), [app]);

	const {
		data: items,
		isInitialLoading: isLoading,
		loadError: errorMessage,
		reload,
	} = useVaultDataLoader<KanbanListItem[]>({
		initialData: [],
		debounceMs: 250,
		load,
		reloadDeps: [load],
		errorMessage: 'Failed to load kanban boards.',
		errorLogLabel: 'Failed to load kanban boards',
		subscribeRefresh: useCallback(
			(scheduleReload) =>
				registerKanbanBoardRefresh({
					app,
					shouldRefresh: (refreshEvent) =>
						shouldRefreshKanbanBoardIndex({
							app,
							file: refreshEvent.file,
							event: refreshEvent.event,
							oldPath: refreshEvent.oldPath,
							maxDepth: KANBAN_BOARD_MAX_DEPTH,
							trackedPaths: boardPathsRef.current,
						}),
					onReload: scheduleReload,
				}),
			[app],
		),
	});

	useEffect(() => {
		boardPathsRef.current = new Set(items.map((item) => item.path));
	}, [items]);

	return {
		items,
		isLoading,
		errorMessage,
		reload,
	};
};

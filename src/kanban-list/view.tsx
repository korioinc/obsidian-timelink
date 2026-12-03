import { MountedItemView } from '../shared/view/mounted-item-view';
import { runActionWithErrorNotice } from '../shared/view/workspace-navigation';
import { KanbanBoardCard } from './_components/kanban-board-card';
import { KANBAN_LIST_VIEW_ICON, KANBAN_LIST_VIEW_TYPE } from './constants';
import { useKanbanListData } from './hooks/use-kanban-list-data';
import type { KanbanListItem, KanbanListPluginContext } from './types';
import type { WorkspaceLeaf } from 'obsidian';
import { render } from 'preact';
import { useCallback, useMemo } from 'preact/hooks';

const KanbanListRoot = ({ plugin }: { plugin: KanbanListPluginContext }) => {
	const { items, isLoading, errorMessage, reload } = useKanbanListData(plugin.app);
	const dateFormatter = useMemo(
		() =>
			new Intl.DateTimeFormat(undefined, {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit',
			}),
		[],
	);

	const handleOpenBoard = useCallback(
		(item: KanbanListItem) => {
			void runActionWithErrorNotice(
				'Failed to open kanban board',
				'Failed to open kanban board.',
				() => plugin.openKanbanBoard(item.path),
			);
		},
		[plugin],
	);

	const handleRefresh = useCallback(() => {
		void runActionWithErrorNotice(
			'Failed to refresh kanban boards',
			'Failed to refresh kanban boards.',
			reload,
		);
	}, [reload]);

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--background-primary)]">
			<div className="flex shrink-0 items-center justify-between border-b border-[var(--background-modifier-border)] px-4 py-3">
				<div className="text-lg font-semibold text-[color:var(--text-normal)]">Kanban list</div>
				<button
					type="button"
					className="rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-3 py-1.5 text-sm font-medium text-[color:var(--text-normal)] transition hover:bg-[var(--background-secondary-alt)]"
					onClick={handleRefresh}
				>
					Refresh
				</button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-4">
				{errorMessage ? (
					<div className="rounded-lg border border-dashed border-[var(--background-modifier-error)] p-4 text-sm text-[color:var(--text-error)]">
						{errorMessage}
					</div>
				) : isLoading ? (
					<div className="rounded-lg border border-dashed border-[var(--background-modifier-border)] p-4 text-sm text-[color:var(--text-muted)]">
						Loading kanban boards...
					</div>
				) : items.length === 0 ? (
					<div className="rounded-lg border border-dashed border-[var(--background-modifier-border)] p-4 text-sm text-[color:var(--text-muted)]">
						No kanban boards found.
					</div>
				) : (
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{items.map((item) => (
							<KanbanBoardCard
								key={item.path}
								dateFormatter={dateFormatter}
								item={item}
								onOpenBoard={handleOpenBoard}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
};

export class TimeLinkKanbanListView extends MountedItemView {
	private plugin: KanbanListPluginContext;

	constructor(leaf: WorkspaceLeaf, plugin: KanbanListPluginContext) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return KANBAN_LIST_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Kanban list';
	}

	getIcon(): string {
		return KANBAN_LIST_VIEW_ICON;
	}

	protected mountMountedView(container: HTMLElement): void {
		render(<KanbanListRoot plugin={this.plugin} />, container);
	}

	protected unmountMountedView(containerEl: HTMLElement): void {
		render(null, containerEl);
	}
}

import { MountedItemView } from '../shared/view/mounted-item-view';
import { runActionWithErrorNotice } from '../shared/view/workspace-navigation';
import { GanttHeader } from './_components/GanttHeader';
import { GanttStatePanel } from './_components/GanttStatePanel';
import { GanttYearGrid } from './_components/GanttYearGrid';
import { GANTT_VIEW_ICON, GANTT_VIEW_TYPE } from './constants';
import { useGanttData } from './hooks/use-gantt-data';
import type { GanttPluginContext } from './types';
import type { WorkspaceLeaf } from 'obsidian';
import { render } from 'preact';
import { useCallback } from 'preact/hooks';

const GanttRoot = ({ plugin }: { plugin: GanttPluginContext }) => {
	const {
		yearView,
		year,
		isLoading,
		errorMessage,
		scrollToTodayRequestKey,
		goToPrevYear,
		goToNextYear,
		goToToday,
	} = useGanttData(plugin);

	const handleOpenBoard = useCallback(
		(boardPath: string) => {
			void runActionWithErrorNotice(
				'Failed to open kanban board from gantt',
				'Failed to open kanban board.',
				() => plugin.openKanbanBoard(boardPath),
			);
		},
		[plugin],
	);

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--background-primary)]">
			<GanttHeader
				year={year}
				onPrevYear={goToPrevYear}
				onNextYear={goToNextYear}
				onCurrentYear={goToToday}
			/>
			{errorMessage ? (
				<GanttStatePanel message={errorMessage} tone="error" />
			) : isLoading ? (
				<GanttStatePanel message="Loading gantt chart..." />
			) : yearView.rows.length === 0 ? (
				<GanttStatePanel message={`No linked calendar events found in ${year}.`} />
			) : (
				<GanttYearGrid
					view={yearView}
					onOpenBoard={handleOpenBoard}
					scrollToTodayRequestKey={scrollToTodayRequestKey}
				/>
			)}
		</div>
	);
};

export class TimeLinkGanttView extends MountedItemView {
	private plugin: GanttPluginContext;

	constructor(leaf: WorkspaceLeaf, plugin: GanttPluginContext) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return GANTT_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Gantt';
	}

	getIcon(): string {
		return GANTT_VIEW_ICON;
	}

	protected mountMountedView(container: HTMLElement): void {
		render(<GanttRoot plugin={this.plugin} />, container);
	}

	protected unmountMountedView(containerEl: HTMLElement): void {
		render(null, containerEl);
	}
}

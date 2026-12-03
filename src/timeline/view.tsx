import { EventLoadErrorPanel } from '../shared/event/EventLoadErrorPanel';
import { useDatedEventViewController } from '../shared/hooks/use-dated-event-view-controller';
import {
	DatedEventItemView,
	type DatedEventItemViewPluginContext,
} from '../shared/view/mounted-item-view';
import { TimelineHeader } from './_components/TimelineHeader';
import { TIMELINE_VIEW_ICON, TIMELINE_VIEW_TYPE } from './constants';
import { buildTimelineHeaderTitle } from './services/model-service';
import type { TimelineUIProps } from './types';
import { TimelineDayView } from './view/timeline-day-view';
import type { App, WorkspaceLeaf } from 'obsidian';
import { render } from 'preact';

type TimelineViewPluginContext = DatedEventItemViewPluginContext<TimelineUIProps['calendar']>;

const TimelineRoot = ({ app, calendar, onOpenNote }: TimelineUIProps) => {
	const {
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
	} = useDatedEventViewController({
		app,
		calendar,
		creator: 'timeline',
		viewMode: 'day',
		onOpenNote,
		errorMessage: 'Failed to load the timeline.',
	});

	return (
		<div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
			{loadError ? (
				<EventLoadErrorPanel
					message={loadError}
					onRetry={() => {
						void reload();
					}}
				/>
			) : (
				<>
					<div className="sticky top-0 z-40 shrink-0 bg-[var(--background-primary)]">
						<TimelineHeader
							title={buildTimelineHeaderTitle(currentDate, now)}
							onPrev={handlePrev}
							onNext={handleNext}
							onToday={handleToday}
						/>
					</div>
					<TimelineDayView
						app={app}
						events={events}
						onOpenNote={handleOpenNote}
						onSaveEvent={handleSaveEvent}
						onDeleteEvent={handleDeleteEvent}
						onMoveEvent={handleMoveEvent}
						onCreateEvent={handleCreateEvent}
						currentDate={currentDate}
						now={now}
					/>
				</>
			)}
		</div>
	);
};

export class TimeLinkTimelineView extends DatedEventItemView<TimelineUIProps['calendar']> {
	constructor(leaf: WorkspaceLeaf, plugin: TimelineViewPluginContext) {
		super(leaf, plugin);
	}

	getViewType(): string {
		return TIMELINE_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Timeline';
	}

	getIcon(): string {
		return TIMELINE_VIEW_ICON;
	}

	protected getNotReadyText(): string {
		return 'Timeline not ready.';
	}

	protected mountDatedView(
		containerEl: HTMLElement,
		app: App,
		calendar: TimelineUIProps['calendar'],
		onOpenNote: (path: string) => Promise<void> | void,
	): void {
		render(<TimelineRoot app={app} calendar={calendar} onOpenNote={onOpenNote} />, containerEl);
	}

	protected unmountDatedView(containerEl: HTMLElement): void {
		render(null, containerEl);
	}
}

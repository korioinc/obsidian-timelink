import { confirmAndRemoveLane, showLaneMenu } from '../view/lane-menu';
import { CheckIcon, ChevronIcon, DragIcon, MenuIcon, XIcon } from './icons';
import type { App } from 'obsidian';
import { h } from 'preact';

type LaneColumnHeaderProps = {
	app: App;
	laneId: string;
	laneTitle: string;
	laneIds: string[];
	isListView: boolean;
	cardCount: number;
	dragHandleRef: { current: HTMLDivElement | null };
	isCollapsed: boolean;
	onToggleCollapsed: () => void;
	isEditingTitle: boolean;
	draftLaneTitle: string;
	setDraftLaneTitle: (value: string) => void;
	onStartEditTitle: () => void;
	onSubmitLaneTitle: () => Promise<void>;
	onCancelLaneTitle: () => void;
	onReorderLanes: (order: string[]) => Promise<void>;
	onRemoveLane: (laneId: string) => Promise<void>;
};

export const LaneColumnHeader = ({
	app,
	laneId,
	laneTitle,
	laneIds,
	isListView,
	cardCount,
	dragHandleRef,
	isCollapsed,
	onToggleCollapsed,
	isEditingTitle,
	draftLaneTitle,
	setDraftLaneTitle,
	onStartEditTitle,
	onSubmitLaneTitle,
	onCancelLaneTitle,
	onReorderLanes,
	onRemoveLane,
}: LaneColumnHeaderProps): h.JSX.Element => {
	return (
		<div className="flex items-center gap-1 px-1.5 pb-1">
			<div
				ref={dragHandleRef}
				role="button"
				tabIndex={0}
				aria-label="Drag list to reorder"
				className="inline-flex shrink-0 cursor-grab items-center justify-center rounded-md p-0.5 text-[color:var(--text-normal)] hover:bg-[var(--background-modifier-hover)] hover:text-[color:var(--text-normal)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
				title="Drag to reorder"
			>
				<DragIcon className="h-6 w-6" />
			</div>
			<button
				type="button"
				className="timelink-icon-btn timelink-icon-btn--compact-desktop inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
				aria-label={isCollapsed ? 'Expand list' : 'Collapse list'}
				onClick={onToggleCollapsed}
			>
				<ChevronIcon
					className={
						isCollapsed ? 'h-4 w-4 rotate-180 transition-transform' : 'h-4 w-4 transition-transform'
					}
				/>
			</button>
			{isEditingTitle ? (
				<input
					data-lane-title-input="true"
					className="h-7 min-w-0 flex-1 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-2 text-xs font-semibold tracking-wide text-[color:var(--text-normal)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
					value={draftLaneTitle}
					onInput={(event) => setDraftLaneTitle(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.isComposing) return;
						if (event.key === 'Enter') {
							event.preventDefault();
							void onSubmitLaneTitle();
						} else if (event.key === 'Escape') {
							event.preventDefault();
							onCancelLaneTitle();
						}
					}}
				/>
			) : (
				<div
					role="button"
					tabIndex={0}
					aria-label={`Edit list title ${laneTitle}`}
					title={laneTitle}
					className="min-w-0 flex-1 cursor-text truncate rounded px-1 text-xs font-semibold tracking-wide text-[color:var(--text-normal)] select-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
					onDblClick={onStartEditTitle}
					onKeyDown={(event) => {
						if (event.key === 'Enter' || event.key === 'F2') {
							event.preventDefault();
							onStartEditTitle();
						}
					}}
				>
					{laneTitle}
				</div>
			)}
			<div className="ml-auto flex shrink-0 items-center gap-1">
				{!isEditingTitle && (
					<span className="self-center text-xs font-semibold text-[color:var(--text-muted)]">
						{cardCount}
					</span>
				)}
				{isEditingTitle ? (
					<>
						<button
							type="button"
							className="timelink-icon-btn timelink-icon-btn--compact-desktop timelink-icon-btn--normal inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
							aria-label="Save title"
							onClick={() => void onSubmitLaneTitle()}
						>
							<CheckIcon className="h-4 w-4" />
						</button>
						<button
							type="button"
							className="timelink-icon-btn timelink-icon-btn--compact-desktop inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
							aria-label="Cancel"
							onClick={onCancelLaneTitle}
						>
							<XIcon className="h-4 w-4" />
						</button>
					</>
				) : (
					<>
						<button
							type="button"
							aria-label={`List options for ${laneTitle}`}
							className="timelink-icon-btn timelink-icon-btn--compact-desktop inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
							onClick={(event) => {
								showLaneMenu({
									app,
									event,
									anchorEl: event.currentTarget,
									laneId,
									laneTitle,
									laneIds,
									isListView,
									onStartEditTitle,
									onReorderLanes,
									onRemoveLane,
								});
							}}
						>
							<MenuIcon size={14} />
						</button>
						<button
							type="button"
							aria-label={`Delete list ${laneTitle}`}
							className="timelink-icon-btn timelink-icon-btn--compact-desktop inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
							onClick={() => {
								void confirmAndRemoveLane(app, laneId, laneTitle, onRemoveLane);
							}}
						>
							<XIcon size={18} className="h-4 w-4" />
						</button>
					</>
				)}
			</div>
		</div>
	);
};

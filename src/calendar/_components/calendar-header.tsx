import type { CalendarHeaderView, CalendarViewMode } from '../types';
import type { JSX } from 'preact';

type CalendarHeaderProps = {
	title: string;
	onPrev: () => void;
	onNext: () => void;
	onToday: () => void;
	viewMode: CalendarViewMode;
	onViewChange: (next: CalendarViewMode) => void;
};

const VIEW_OPTIONS: CalendarHeaderView[] = [
	{ value: 'month', label: 'Month' },
	{ value: 'week', label: 'Week' },
	{ value: 'day', label: 'Day' },
	{ value: 'list', label: 'List' },
];

export const CalendarHeader = ({
	title,
	onPrev,
	onNext,
	onToday,
	viewMode,
	onViewChange,
}: CalendarHeaderProps): JSX.Element => (
	<div
		className="mb-1 flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--background-modifier-border)] px-1 py-1.5 sm:mb-2 sm:gap-3 sm:px-2 sm:py-2"
		style={{
			borderColor: 'color-mix(in srgb, var(--background-modifier-border) 26%, transparent)',
		}}
	>
		<div className="flex items-center gap-2">
			<button
				className="timelink-calendar-nav-icon-btn inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
				type="button"
				aria-label="Previous"
				onPointerDown={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					onPrev();
				}}
			>
				←
			</button>
			<button
				className="timelink-calendar-nav-icon-btn inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
				type="button"
				aria-label="Next"
				onPointerDown={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					onNext();
				}}
			>
				→
			</button>
			<button
				className="timelink-calendar-nav-btn inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md tracking-[0.18em] uppercase transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
				type="button"
				onPointerDown={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					onToday();
				}}
			>
				Today
			</button>
		</div>
		<div className="text-lg font-semibold tracking-tight text-[color:var(--text-normal)] sm:text-[24px]">
			{title}
		</div>
		<div className="flex w-full items-center gap-2 sm:w-auto">
			{VIEW_OPTIONS.map((option) => {
				const isActive = option.value === viewMode;
				return (
					<button
						type="button"
						aria-pressed={isActive}
						className={`timelink-calendar-view-btn relative inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center rounded-md tracking-[0.08em] uppercase transition focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)] active:translate-y-[1px] sm:min-w-[64px] sm:flex-none sm:tracking-[0.16em] ${
							isActive ? 'z-10' : ''
						}`}
						key={option.value}
						onPointerDown={(event) => {
							event.preventDefault();
							event.stopPropagation();
						}}
						onClick={(event) => {
							event.preventDefault();
							event.stopPropagation();
							onViewChange(option.value);
						}}
					>
						{option.label}
					</button>
				);
			})}
		</div>
	</div>
);

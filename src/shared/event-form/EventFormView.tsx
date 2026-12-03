import { normalizeHexColor } from '../utils/normalize-hex-color';
import { EXTRA_COLORS, getDefaultEventColorHex } from './event-form-color';
import type { EventFormProps } from './event-form-types';
import { useEventFormDraft } from './use-event-form-draft';
import { useMemo } from 'preact/hooks';

export const EventFormView = (props: EventFormProps) => {
	const {
		draft,
		setDraft,
		updateDraft,
		showTimeInputs,
		showCompleted,
		showQuickSetNextHourTask,
		handleQuickSetNextHourTask,
	} = useEventFormDraft(props);

	const defaultColorHex = useMemo(() => getDefaultEventColorHex(), []);
	const safeColor = draft.color ?? '';
	const isDefaultSelected = safeColor.trim().length === 0;
	const palette = [
		{ value: '', swatch: 'var(--interactive-accent)', label: 'Default' },
		...EXTRA_COLORS.map((paletteColor) => ({
			value: paletteColor,
			swatch: paletteColor,
			label: paletteColor,
		})),
	];
	const displayedColor = safeColor.trim().length > 0 ? safeColor : defaultColorHex;

	const {
		primaryActionLabel,
		secondaryActionLabel,
		allDayLabel,
		taskEventLabel,
		completedLabel,
		noteActionLabel,
		titlePlaceholder,
		primaryAction,
		secondaryAction,
		noteAction,
		titleRef,
		submitOnTitleEnter,
	} = props;

	return (
		<div data-timelink-modal={props.mode}>
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<input
					className="w-full rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-2 text-base font-semibold text-[color:var(--text-normal)]"
					ref={titleRef}
					value={draft.title}
					placeholder={titlePlaceholder}
					onInput={(event) => {
						const value = event.currentTarget.value;
						setDraft((prev) => ({ ...prev, title: value }));
					}}
					onKeyDown={(event) => {
						if (!submitOnTitleEnter) return;
						if (event.key !== 'Enter') return;
						if (event.isComposing) return;
						event.preventDefault();
						void primaryAction(draft);
					}}
				/>
				{noteAction && noteActionLabel ? (
					<button
						className="border border-transparent bg-[var(--background-secondary)] px-4 py-2 text-sm font-medium text-[color:var(--text-normal)]"
						type="button"
						onClick={noteAction}
					>
						{noteActionLabel}
					</button>
				) : null}
			</div>
			<div className="mb-4 flex flex-wrap items-center gap-3">
				<input
					className="h-10 border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-2 text-sm text-[color:var(--text-normal)]"
					type="date"
					value={draft.date}
					onInput={(event) => {
						const value = event.currentTarget.value;
						updateDraft({ date: value });
					}}
				/>
				{showQuickSetNextHourTask ? (
					<button
						className="inline-flex h-10 w-10 items-center justify-center border border-[var(--background-modifier-border)] bg-[var(--background-primary)] text-[color:var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[color:var(--text-normal)]"
						type="button"
						onClick={handleQuickSetNextHourTask}
						aria-label="Set next 1 hour task"
						title="Set next 1 hour task"
					>
						<svg
							className="h-4 w-4"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="8" />
							<path d="M12 8v4l3 2" />
						</svg>
					</button>
				) : null}
				{showTimeInputs ? (
					<div className="flex flex-wrap items-center gap-2">
						<input
							className="h-10 min-w-0 border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-2 text-sm text-[color:var(--text-normal)]"
							type="time"
							value={draft.startTime}
							onInput={(event) => {
								updateDraft({ startTime: event.currentTarget.value });
							}}
						/>
						<input
							className="h-10 min-w-0 border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-2 text-sm text-[color:var(--text-normal)]"
							type="time"
							value={draft.endTime}
							onInput={(event) => {
								updateDraft({ endTime: event.currentTarget.value });
							}}
						/>
					</div>
				) : null}
			</div>
			<div className="flex w-full flex-col items-start gap-3">
				<div className="flex w-full items-center gap-3">
					<label className="inline-flex items-center gap-2 text-sm text-[color:var(--text-normal)]">
						<input
							type="checkbox"
							checked={draft.allDay}
							onChange={(event) => {
								const checked = event.currentTarget.checked;
								updateDraft({ allDay: checked });
							}}
						/>
						<span>{allDayLabel}</span>
					</label>
				</div>
				<label className="inline-flex items-center gap-2 text-sm text-[color:var(--text-normal)]">
					<input
						type="checkbox"
						checked={draft.taskEvent}
						onChange={(event) => {
							const checked = event.currentTarget.checked;
							setDraft((prev) => ({
								...prev,
								taskEvent: checked,
								isCompleted: checked ? prev.isCompleted : false,
							}));
						}}
					/>
					<span>{taskEventLabel}</span>
				</label>
				{showCompleted ? (
					<label className="inline-flex items-center gap-2 text-sm text-[color:var(--text-normal)]">
						<input
							type="checkbox"
							checked={draft.isCompleted}
							onChange={(event) => {
								const checked = event.currentTarget.checked;
								setDraft((prev) => ({ ...prev, isCompleted: checked }));
							}}
						/>
						<span>{completedLabel}</span>
					</label>
				) : null}
			</div>
			<div className="mt-4">
				<div className="mb-2 text-sm font-medium text-[color:var(--text-muted)]">Event color</div>
				<div className="flex flex-wrap items-center gap-3">
					<div className="flex flex-wrap items-center gap-2">
						{palette.map((paletteColor, index) => {
							const isSelected =
								index === 0
									? isDefaultSelected
									: displayedColor.toLowerCase() === paletteColor.value.toLowerCase();
							return (
								<button
									key={paletteColor.value}
									type="button"
									className="h-7 w-7 rounded-full border-2 border-transparent p-0"
									style={{
										backgroundColor: paletteColor.swatch,
										borderColor: isSelected ? 'rgba(255, 255, 255, 0.9)' : 'transparent',
										boxShadow: isSelected
											? '0 0 0 2px rgba(0,0,0,0.25)'
											: '0 0 0 1px rgba(0,0,0,0.12)',
									}}
									onClick={() => setDraft((prev) => ({ ...prev, color: paletteColor.value }))}
									aria-label={`Select ${paletteColor.label}`}
								/>
							);
						})}
					</div>
					<input
						className="h-9 w-[120px] border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-2 text-xs tracking-[0.12em] text-[color:var(--text-normal)] uppercase"
						value={safeColor}
						placeholder={defaultColorHex}
						onInput={(event) => {
							const value = event.currentTarget.value.trim();
							setDraft((prev) => ({ ...prev, color: value }));
						}}
						onBlur={(event) => {
							const resolved = normalizeHexColor(event.currentTarget.value);
							setDraft((prev) => ({ ...prev, color: resolved ?? '' }));
						}}
					/>
				</div>
			</div>
			<div className="mt-6 flex flex-wrap items-center justify-start gap-3">
				<button
					className="border border-transparent bg-[var(--background-secondary)] px-4 py-2 text-sm font-medium text-[color:var(--text-normal)]"
					type="button"
					onClick={() => void primaryAction(draft)}
				>
					{primaryActionLabel}
				</button>
				{secondaryAction && secondaryActionLabel ? (
					<button
						className="ml-auto !border-[rgba(239,68,68,0.72)] !bg-[rgba(239,68,68,0.22)] px-4 py-2 text-sm font-semibold !text-white hover:!border-[rgba(248,113,113,0.9)] hover:!bg-[rgba(239,68,68,0.34)]"
						type="button"
						onClick={secondaryAction}
					>
						{secondaryActionLabel}
					</button>
				) : null}
			</div>
		</div>
	);
};

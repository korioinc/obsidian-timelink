import {
	DEFAULT_EVENT_COLOR,
	formatTime,
	normalizeEventColor,
	toMinutes,
} from '../../../shared/event/model-utils';
import type { EventSegment } from '../../types';
import type { JSX } from 'preact';

type ListEventRowProps = {
	segment: EventSegment;
	kind: 'all-day' | 'timed';
	startMinutes?: number;
	endMinutes?: number;
	onClick: (segment: EventSegment) => void;
	onToggleCompleted: (segment: EventSegment) => void;
};

export const ListEventRow = ({
	segment,
	kind,
	startMinutes,
	endMinutes,
	onClick,
	onToggleCompleted,
}: ListEventRowProps): JSX.Element => {
	const color = normalizeEventColor(segment.event.color) ?? DEFAULT_EVENT_COLOR;
	const resolvedStartMinutes = startMinutes ?? toMinutes(segment.event.startTime) ?? 0;
	const resolvedEndMinutes =
		endMinutes ?? toMinutes(segment.event.endTime, { allow24: true }) ?? resolvedStartMinutes;
	const timeLabel =
		kind === 'all-day'
			? 'all-day'
			: `${formatTime(resolvedStartMinutes)} - ${formatTime(resolvedEndMinutes)}`;

	return (
		<div
			className="flex items-center gap-2 px-4 py-2 text-[13px] text-[color:var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
			onClick={() => onClick(segment)}
		>
			<span className="w-[90px] shrink-0 text-[12px] text-[color:var(--text-muted)]">
				{timeLabel}
			</span>
			<span
				className="inline-flex h-2 w-2 shrink-0 rounded-full"
				style={{ backgroundColor: color }}
			/>
			{segment.event.taskEvent ? (
				<input
					type="checkbox"
					checked={Boolean(segment.event.completed)}
					className="timelink-task-checkbox timelink-task-checkbox--list shrink-0 cursor-pointer accent-[var(--text-success)]"
					onClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => {
						if (event.key === ' ') {
							event.stopPropagation();
						}
					}}
					onChange={(event) => {
						event.stopPropagation();
						event.preventDefault();
						onToggleCompleted(segment);
					}}
				/>
			) : null}
			<span
				className={`min-w-0 wrap-anywhere ${segment.event.completed ? 'line-through opacity-60' : ''}`}
			>
				{segment.event.title}
			</span>
		</div>
	);
};

import type { EventSegment } from '../../types';

type AllDayEventContentProps = {
	segment: EventSegment;
	onToggleCompleted: (segment: EventSegment) => void;
	containerClassName?: string;
};

const ALL_DAY_CHECKBOX_CLASS_NAME =
	'timelink-task-checkbox -translate-y-[1px] shrink-0 cursor-pointer accent-[var(--text-success)]';

export const AllDayEventContent = ({
	segment,
	onToggleCompleted,
	containerClassName = 'inline-flex items-center gap-1',
}: AllDayEventContentProps) => {
	const startTime = segment.event.startTime?.trim() ?? '';
	const hasStartTime = startTime.length > 0;
	const isTaskEvent = Boolean(segment.event.taskEvent);

	return (
		<span className={containerClassName}>
			{isTaskEvent ? (
				<input
					type="checkbox"
					checked={Boolean(segment.event.completed)}
					title={segment.event.completed ? 'Mark incomplete' : 'Mark complete'}
					className={ALL_DAY_CHECKBOX_CLASS_NAME}
					onPointerDown={(event) => {
						event.stopPropagation();
					}}
					onClick={(event) => {
						event.stopPropagation();
					}}
					onChange={(event) => {
						event.stopPropagation();
						event.preventDefault();
						event.currentTarget.checked = !segment.event.completed;
						onToggleCompleted(segment);
					}}
				/>
			) : null}
			{hasStartTime ? <span className="mr-1">{startTime}</span> : null}
			<span
				style={
					segment.event.completed
						? {
								textDecorationLine: 'line-through',
							}
						: undefined
				}
			>
				{segment.event.title}
			</span>
		</span>
	);
};

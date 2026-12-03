import { isSameDay } from '../../../shared/event/model-utils';
import { WEEKDAY_LABELS } from '../../utils/month-calendar-utils';

type DayWeekHeaderProps = {
	cells: Array<{ date: Date }>;
	now?: Date;
};

export const DayWeekHeader = ({ cells, now }: DayWeekHeaderProps) => {
	const referenceNow = now ?? new Date();
	const columnCount = Math.max(1, cells.length);

	return (
		<div className="flex border-x border-[var(--background-modifier-border)]">
			<div className="w-[44px] shrink-0 border-r border-[var(--background-modifier-border)] sm:w-[56px]" />
			<div
				className="grid flex-1 divide-x divide-[var(--background-modifier-border)]"
				style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
			>
				{cells.map((cell, index) => {
					const label = WEEKDAY_LABELS[cell.date.getDay()] ?? '';
					const today = isSameDay(cell.date, referenceNow);
					return (
						<div
							className="bg-transparent py-2 text-center text-xs font-semibold tracking-[0.12em] text-[color:var(--text-muted)] uppercase"
							key={`${label}-${index}`}
						>
							<div className="flex flex-col items-center gap-1">
								<span>{label}</span>
								<span
									className={`inline-flex h-7 w-7 items-center justify-center rounded-full pl-px text-[11px] leading-none font-semibold tabular-nums ${
										today
											? 'bg-[var(--interactive-accent)] text-[color:var(--text-on-accent)]'
											: 'bg-[var(--background-modifier-hover)] text-[color:var(--text-normal)]'
									}`}
								>
									{cell.date.getDate()}
								</span>
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
};

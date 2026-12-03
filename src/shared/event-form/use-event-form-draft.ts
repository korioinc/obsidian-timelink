import { updateEventFormDraft } from '../event/event-draft';
import { addDays, formatDateKey, parseDateKey } from '../event/model-utils';
import type { EventFormDraft, EventFormProps } from './event-form-types';
import { useEffect, useState } from 'preact/hooks';

const toDraft = (props: EventFormProps): EventFormDraft => ({
	title: props.title,
	date: props.date,
	endDate: props.endDate,
	allDay: props.allDay,
	taskEvent: props.taskEvent,
	isCompleted: props.isCompleted,
	startTime: props.startTime ?? '',
	endTime: props.endTime ?? '',
	color: props.color ?? '',
});

const formatHourBoundary = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

export const getNextHourTaskTimeRange = (
	now: Date,
): { dateOffsetDays: number; startTime: string; endTime: string } => {
	const currentHour = now.getHours();
	const startHour = (currentHour + 1) % 24;
	const endHour = (startHour + 1) % 24;
	return {
		dateOffsetDays: currentHour === 23 ? 1 : 0,
		startTime: formatHourBoundary(startHour),
		endTime: formatHourBoundary(endHour),
	};
};

export const useEventFormDraft = (props: EventFormProps) => {
	const [draft, setDraft] = useState<EventFormDraft>(() => toDraft(props));

	useEffect(() => {
		setDraft(toDraft(props));
	}, [
		props.mode,
		props.title,
		props.date,
		props.endDate,
		props.allDay,
		props.taskEvent,
		props.isCompleted,
		props.startTime,
		props.endTime,
		props.color,
	]);

	const showTimeInputs = !draft.allDay;
	const showCompleted = draft.taskEvent;
	const todayKey = formatDateKey(new Date());
	const hasEmptyTimes = !draft.startTime.trim() && !draft.endTime.trim();
	const showQuickSetNextHourTask =
		props.mode === 'edit' && draft.date === todayKey && (draft.allDay || hasEmptyTimes);

	const updateDraft = (patch: Partial<EventFormDraft>) => {
		setDraft((prev) => updateEventFormDraft(prev, patch, toDraft(props)));
	};

	const handleQuickSetNextHourTask = () => {
		const { dateOffsetDays, startTime, endTime } = getNextHourTaskTimeRange(new Date());
		const baseDate = draft.date ? parseDateKey(draft.date) : new Date();
		const nextDate =
			dateOffsetDays > 0 ? formatDateKey(addDays(baseDate, dateOffsetDays)) : draft.date;
		const nextDraft: EventFormDraft = {
			...draft,
			date: nextDate,
			endDate: undefined,
			allDay: false,
			taskEvent: true,
			startTime,
			endTime,
		};
		void props.primaryAction(nextDraft);
	};

	return {
		draft,
		setDraft,
		updateDraft,
		showTimeInputs,
		showCompleted,
		showQuickSetNextHourTask,
		handleQuickSetNextHourTask,
	};
};

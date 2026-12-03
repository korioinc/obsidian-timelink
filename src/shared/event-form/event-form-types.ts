import type { EventDraft } from '../event/event-draft';
import type { RefObject } from 'preact';

type EventFormMode = 'create' | 'edit';

export type EventFormDraft = EventDraft;

export type EventFormProps = {
	mode: EventFormMode;
	headerTitle?: string;
	title: string;
	date: string;
	endDate?: string;
	allDay: boolean;
	taskEvent: boolean;
	isCompleted: boolean;
	startTime?: string;
	endTime?: string;
	color?: string;
	primaryActionLabel: string;
	secondaryActionLabel?: string;
	allDayLabel: string;
	taskEventLabel: string;
	completedLabel: string;
	noteActionLabel?: string;
	titlePlaceholder?: string;
	primaryAction: (draft: EventFormDraft) => Promise<void> | void;
	secondaryAction?: () => void;
	noteAction?: () => void;
	onClose: () => void;
	titleRef?: RefObject<HTMLInputElement>;
	submitOnTitleEnter?: boolean;
};

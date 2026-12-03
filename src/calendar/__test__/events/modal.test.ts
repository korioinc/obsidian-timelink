import {
	createAllDayEventSegment as createSegment,
	createEventModalState as createModalState,
} from '../../../shared/__test__/helpers/event-factories.ts';
import {
	buildModalActionHandlers,
	createGridEventClickHandler,
	handleCreateSaveFactory,
	handleModalSaveFactory,
	handleToggleCompletedFactory,
	type ModalInFlightRefs,
} from '../../../shared/event/modal-interaction.ts';
import { handleDateClickFactory } from '../../hooks/use-calendar-interaction-handlers.ts';
import type { CalendarEvent, CreateEventState, EventSegment } from '../../types';
import { assert, test } from 'vitest';

void test('handleToggleCompletedFactory toggles task event completion only', () => {
	let savedCount = 0;
	let nextCompleted: boolean | undefined;
	const onSave = (next: [CalendarEvent, EventSegment['location']]) => {
		savedCount += 1;
		nextCompleted = next[0].completed;
	};
	const handleToggleCompleted = handleToggleCompletedFactory(onSave);

	handleToggleCompleted(createSegment({ taskEvent: true, completed: false }));
	assert.strictEqual(savedCount, 1);
	assert.strictEqual(nextCompleted, true);

	handleToggleCompleted(createSegment({ taskEvent: false, completed: false }));
	assert.strictEqual(savedCount, 1);
});

void test('handleDateClickFactory closes open more menu and blocks create when dragging', () => {
	let closeCount = 0;
	let createCount = 0;
	const handler = handleDateClickFactory(
		() => ({ dateKey: '2026-03-01' }),
		() => createSegment(),
		{ current: false },
		() => {
			closeCount += 1;
		},
		() => {
			createCount += 1;
		},
	);

	handler('2026-03-05');

	assert.strictEqual(closeCount, 0);
	assert.strictEqual(createCount, 0);
});

void test('handleDateClickFactory opens create modal when menu is not open', () => {
	let startDate = '';
	let endDate = '';
	let allDay = false;
	const handler = handleDateClickFactory(
		() => null,
		() => null,
		{ current: false },
		() => undefined,
		(next) => {
			startDate = next.startDate;
			endDate = next.endDate;
			allDay = next.allDay;
		},
	);

	handler('2026-03-05');

	assert.strictEqual(startDate, '2026-03-05');
	assert.strictEqual(endDate, '');
	assert.strictEqual(allDay, true);
});

void test('handleModalSaveFactory validates draft and normalizes saved event', () => {
	const segment = createSegment({
		title: 'Before',
		allDay: false,
		date: '2026-03-03',
		endDate: '2026-03-04',
		taskEvent: true,
		completed: false,
		startTime: '09:00',
		endTime: '10:00',
		color: '#ABCDEF',
	});
	const modal = createModalState(segment);
	let noticeMessage = '';
	let saveCount = 0;
	let savedDate: string | undefined;
	let savedEndDate: string | null | undefined;
	let savedStartTime: string | undefined | null;
	let savedEndTime: string | undefined | null;
	let savedColor: string | undefined;
	let savedCompleted: boolean | undefined;
	let modalClosed = false;

	const handleModalSave = handleModalSaveFactory(
		() => modal,
		(next) => {
			saveCount += 1;
			savedDate = next[0].date;
			savedEndDate = next[0].endDate;
			savedStartTime = next[0].startTime;
			savedEndTime = next[0].endTime;
			savedColor = next[0].color;
			savedCompleted = next[0].completed;
		},
		(next) => {
			modalClosed = next === null;
		},
		(message) => {
			noticeMessage = message;
		},
	);

	handleModalSave({
		title: ' ',
		date: '2026-03-03',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '09:00',
		endTime: '10:00',
		color: '#ABCDEF',
	});
	assert.strictEqual(noticeMessage, 'Please enter a title.');
	assert.strictEqual(saveCount, 0);

	noticeMessage = '';
	handleModalSave({
		title: 'After',
		date: '2026-03-03',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '',
		endTime: '10:00',
		color: '#ABCDEF',
	});
	assert.strictEqual(noticeMessage, 'Start and end times are required for timed events.');
	assert.strictEqual(saveCount, 0);

	handleModalSave({
		title: 'After',
		date: '2026-03-05',
		allDay: true,
		taskEvent: true,
		isCompleted: true,
		startTime: '',
		endTime: '',
		color: 'blue',
	});
	assert.strictEqual(saveCount, 1);
	assert.strictEqual(savedDate, '2026-03-05');
	assert.strictEqual(savedEndDate, undefined);
	assert.strictEqual(savedStartTime, undefined);
	assert.strictEqual(savedEndTime, undefined);
	assert.strictEqual(savedColor, undefined);
	assert.strictEqual(savedCompleted, true);
	assert.strictEqual(modalClosed, true);
});

void test('handleCreateSaveFactory validates and creates normalized timed event', () => {
	const createModal: CreateEventState = {
		title: '',
		startDate: '2026-03-05',
		endDate: '2026-03-06',
		allDay: false,
		taskEvent: true,
		startTime: '09:00',
		endTime: '10:00',
		isCompleted: false,
		color: '',
	};
	let noticeMessage = '';
	let createCount = 0;
	let createdDate: string | undefined;
	let createdEndDate: string | null | undefined;
	let createdStartTime: string | undefined | null;
	let createdEndTime: string | undefined | null;
	let createdColor: string | undefined;
	let closed = false;

	const handleCreateSave = handleCreateSaveFactory(
		() => createModal,
		(next) => {
			createCount += 1;
			createdDate = next.date;
			createdEndDate = next.endDate;
			createdStartTime = next.startTime;
			createdEndTime = next.endTime;
			createdColor = next.color;
		},
		(next) => {
			closed = next === null;
		},
		(message) => {
			noticeMessage = message;
		},
	);

	handleCreateSave({
		title: ' ',
		date: '2026-03-05',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '09:00',
		endTime: '10:00',
		color: '#abc',
	});
	assert.strictEqual(noticeMessage, 'Please enter a title.');
	assert.strictEqual(createCount, 0);

	noticeMessage = '';
	handleCreateSave({
		title: 'Created',
		date: '2026-03-05',
		allDay: false,
		taskEvent: true,
		isCompleted: true,
		startTime: '',
		endTime: '11:00',
		color: '#abc',
	});
	assert.strictEqual(noticeMessage, 'Start and end times are required for timed events.');
	assert.strictEqual(createCount, 0);

	handleCreateSave({
		title: 'Created',
		date: '2026-03-05',
		allDay: false,
		taskEvent: true,
		isCompleted: true,
		startTime: '09:30',
		endTime: '11:00',
		color: '#abc',
	});

	assert.strictEqual(createCount, 1);
	assert.strictEqual(createdDate, '2026-03-05');
	assert.strictEqual(createdEndDate, '2026-03-06');
	assert.strictEqual(createdStartTime, '09:30');
	assert.strictEqual(createdEndTime, '11:00');
	assert.strictEqual(createdColor, '#AABBCC');
	assert.strictEqual(closed, true);
});

void test('handleCreateSaveFactory persists next-day endDate for overnight timed event', () => {
	const createModal: CreateEventState = {
		title: '',
		startDate: '2026-06-12',
		endDate: '',
		allDay: false,
		taskEvent: true,
		startTime: '20:00',
		endTime: '01:01',
		isCompleted: false,
		color: '',
	};
	let createdEndDate: string | null | undefined;
	let createdStartTime: string | undefined | null;
	let createdEndTime: string | undefined | null;

	const handleCreateSave = handleCreateSaveFactory(
		() => createModal,
		(next) => {
			createdEndDate = next.endDate;
			createdStartTime = next.startTime;
			createdEndTime = next.endTime;
		},
		() => undefined,
		() => undefined,
	);

	handleCreateSave({
		title: 'expo conf',
		date: '2026-06-12',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '20:00',
		endTime: '01:01',
		color: '',
	});

	assert.strictEqual(createdEndDate, '2026-06-13');
	assert.strictEqual(createdStartTime, '20:00');
	assert.strictEqual(createdEndTime, '01:01');
});

void test('handleCreateSaveFactory does not persist endDate for same-day timed event', () => {
	const createModal: CreateEventState = {
		title: '',
		startDate: '2026-06-12',
		endDate: '',
		allDay: false,
		taskEvent: true,
		startTime: '20:00',
		endTime: '21:00',
		isCompleted: false,
		color: '',
	};
	let createdEndDate: string | null | undefined = null;

	const handleCreateSave = handleCreateSaveFactory(
		() => createModal,
		(next) => {
			createdEndDate = next.endDate;
		},
		() => undefined,
		() => undefined,
	);

	handleCreateSave({
		title: 'same day',
		date: '2026-06-12',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '20:00',
		endTime: '21:00',
		color: '',
	});

	assert.strictEqual(createdEndDate, undefined);
});

void test('handleModalSaveFactory persists next-day endDate for overnight timed event', () => {
	const segment = createSegment({
		title: 'expo conf',
		allDay: false,
		date: '2026-06-12',
		endDate: undefined,
		taskEvent: true,
		startTime: '20:00',
		endTime: '01:01',
	});
	const modal = createModalState(segment);
	let savedEndDate: string | null | undefined;
	let savedStartTime: string | undefined | null;
	let savedEndTime: string | undefined | null;

	const handleModalSave = handleModalSaveFactory(
		() => modal,
		(next) => {
			savedEndDate = next[0].endDate;
			savedStartTime = next[0].startTime;
			savedEndTime = next[0].endTime;
		},
		() => undefined,
		() => undefined,
	);

	handleModalSave({
		title: 'expo conf',
		date: '2026-06-12',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '20:00',
		endTime: '01:01',
		color: '',
	});

	assert.strictEqual(savedEndDate, '2026-06-13');
	assert.strictEqual(savedStartTime, '20:00');
	assert.strictEqual(savedEndTime, '01:01');
});

void test('handleModalSaveFactory preserves explicit next-day midnight endDate', () => {
	const segment = createSegment({
		title: 'midnight boundary',
		allDay: false,
		date: '2026-06-12',
		endDate: '2026-06-13',
		taskEvent: true,
		startTime: '20:00',
		endTime: '00:00',
	});
	const modal = createModalState(segment);
	let savedEndDate: string | null | undefined;

	const handleModalSave = handleModalSaveFactory(
		() => modal,
		(next) => {
			savedEndDate = next[0].endDate;
		},
		() => undefined,
		() => undefined,
	);

	handleModalSave({
		title: 'midnight boundary',
		date: '2026-06-12',
		allDay: false,
		taskEvent: true,
		isCompleted: false,
		startTime: '20:00',
		endTime: '00:00',
		color: '',
	});

	assert.strictEqual(savedEndDate, '2026-06-13');
});

void test('buildModalActionHandlers passes linked note deletion choice after approval', async () => {
	const segment = createSegment({ title: 'Delete me' });
	const modal = createModalState(segment);
	let deleteCount = 0;
	let closed = false;

	const deniedHandlers = buildModalActionHandlers({
		modal,
		setModal: (next) => {
			closed = next === null;
		},
		onDeleteEvent: () => {
			deleteCount += 1;
		},
		confirmDeleteEvent: () => ({ approved: false, deleteLinkedNote: true }),
		onOpenNote: () => undefined,
		notice: () => undefined,
	});

	deniedHandlers.handleModalDelete();
	await Promise.resolve();

	assert.strictEqual(deleteCount, 0);
	assert.strictEqual(closed, false);

	const approvedHandlers = buildModalActionHandlers({
		modal,
		setModal: (next) => {
			closed = next === null;
		},
		onDeleteEvent: (event, options) => {
			deleteCount += 1;
			assert.strictEqual(event[0].title, 'Delete me');
			assert.deepEqual(options, { deleteLinkedNote: true });
		},
		confirmDeleteEvent: () => ({ approved: true, deleteLinkedNote: true }),
		onOpenNote: () => undefined,
		notice: () => undefined,
	});

	approvedHandlers.handleModalDelete();
	await Promise.resolve();

	assert.strictEqual(deleteCount, 1);
	assert.strictEqual(closed, true);
});

void test('createGridEventClickHandler normalizes legacy 24:00 modal end time to next-day 00:00', () => {
	const segment = createSegment({
		allDay: false,
		date: '2026-03-05',
		startTime: '23:00',
		endTime: '24:00',
		endDate: undefined,
	});
	let modalEndTime = '';
	let modalEndDate: string | undefined | null = null;

	const handler = createGridEventClickHandler(
		(next) => {
			modalEndTime = next.endTime;
			modalEndDate = next.segment.event.endDate;
		},
		() => undefined,
		() => false,
		{ current: false },
	);

	handler(segment);

	assert.strictEqual(modalEndTime, '00:00');
	assert.strictEqual(modalEndDate, '2026-03-06');
});

void test('editing a continuation segment preserves the event start date', () => {
	const segment = createSegment(
		{
			title: 'Cross-day event',
			allDay: false,
			date: '2026-03-05',
			endDate: '2026-03-06',
			startTime: '23:00',
			endTime: '02:00',
		},
		{
			start: '2026-03-06',
			end: '2026-03-06',
			span: 1,
		},
	);
	const openedModals: ReturnType<typeof createModalState>[] = [];

	const handleEventClick = createGridEventClickHandler(
		(next) => {
			openedModals.push(next);
		},
		() => undefined,
		() => false,
		{ current: false },
	);
	handleEventClick(segment);

	const openedModal = openedModals[0];
	assert.ok(openedModal);
	assert.strictEqual(openedModal.date, '2026-03-05');

	let savedDate: string | undefined;
	const handleModalSave = handleModalSaveFactory(
		() => openedModal,
		(next) => {
			savedDate = next[0].date;
		},
		() => undefined,
		() => undefined,
	);
	handleModalSave({
		title: openedModal.title,
		date: openedModal.date,
		allDay: openedModal.allDay,
		taskEvent: openedModal.taskEvent,
		isCompleted: openedModal.isCompleted,
		startTime: openedModal.startTime,
		endTime: openedModal.endTime,
		color: openedModal.color,
	});

	assert.strictEqual(savedDate, '2026-03-05');
});

void test('handleModalSaveFactory deduplicates concurrent submits, recovers on sync throw, and ignores stale active modal closes', async () => {
	const segment = createSegment({ title: 'First', date: '2026-03-05', allDay: true });
	const modalA = createModalState(segment);
	const modalB = createModalState(
		createSegment({ title: 'Second', date: '2026-03-06', allDay: true }),
	);
	let activeModal: typeof modalA | null = modalA;
	let resolveSave: (value: boolean) => void = () => undefined;
	let saveCalls = 0;
	const closedModals: Array<unknown> = [];
	const notices: string[] = [];
	const savingRef: ModalInFlightRefs['saving'] = { current: false };

	const handleModalSave = handleModalSaveFactory(
		() => activeModal,
		() => {
			saveCalls += 1;
			return new Promise<boolean>((resolve) => {
				resolveSave = resolve;
			});
		},
		(next) => {
			closedModals.push(next);
			activeModal = next;
		},
		(message) => notices.push(message),
		savingRef,
	);

	const draft = {
		title: 'Updated',
		date: '2026-03-05',
		allDay: true,
		taskEvent: false,
		isCompleted: false,
		startTime: '',
		endTime: '',
		color: '',
	};

	handleModalSave(draft);
	handleModalSave(draft);
	assert.strictEqual(saveCalls, 1);
	assert.strictEqual(savingRef.current, true);

	// Switch active modal before first save settles.
	activeModal = modalB;
	resolveSave(true);
	await Promise.resolve();
	await Promise.resolve();
	assert.strictEqual(savingRef.current, false);
	assert.deepEqual(closedModals, []);
	assert.strictEqual(activeModal, modalB);

	// Sync throw resets savingRef cleanly.
	const errorSpy = console.error;
	console.error = () => undefined;
	try {
		const throwingSave = handleModalSaveFactory(
			() => modalB,
			() => {
				throw new Error('sync boom');
			},
			() => undefined,
			(message) => notices.push(message),
			savingRef,
		);
		throwingSave(draft);
		assert.strictEqual(savingRef.current, false);
		assert.deepEqual(notices, ['Failed to save the event.']);
	} finally {
		console.error = errorSpy;
	}
});

import { hasLinkedCardNote } from '../../event-form/delete-event-confirmation.ts';
import {
	buildEventModalState,
	updateEventFormDraft,
	type EventDraft,
} from '../../event/event-draft.ts';
import { createEventInteractionHandlers } from '../../event/modal-interaction.ts';
import type { CreateEventState, EventModalState } from '../../event/types.ts';
import { TFile } from 'obsidian';
import { assert, test } from 'vitest';

const ORIGINAL_TIMED = {
	title: 'Night shift',
	date: '2026-03-02',
	endDate: '2026-03-03',
	allDay: false,
	taskEvent: true,
	isCompleted: false,
	startTime: '23:00',
	endTime: '01:00',
	color: '',
};

void test('updateEventFormDraft shifts endDate by delta when date changes', () => {
	const next = updateEventFormDraft(
		{ ...ORIGINAL_TIMED, endDate: '2026-03-04' },
		{ date: '2026-03-05' },
		ORIGINAL_TIMED,
	);
	assert.strictEqual(next.date, '2026-03-05');
	assert.strictEqual(next.endDate, '2026-03-07');
});

void test('updateEventFormDraft clears overnight endDate when toggled to allDay', () => {
	const next = updateEventFormDraft(ORIGINAL_TIMED, { allDay: true }, ORIGINAL_TIMED);
	assert.strictEqual(next.allDay, true);
	assert.strictEqual(next.endDate, undefined);
});

void test('updateEventFormDraft clears stale overnight endDate after intermediate time edits', () => {
	const step1 = updateEventFormDraft(ORIGINAL_TIMED, { startTime: '09:00' }, ORIGINAL_TIMED);
	assert.strictEqual(step1.endDate, '2026-03-03');
	const step2 = updateEventFormDraft(step1, { endTime: '10:00' }, ORIGINAL_TIMED);
	assert.strictEqual(step2.endDate, undefined);
});

void test('updateEventFormDraft preserves explicit multi-day endDate on daytime time edits', () => {
	const multiDay = {
		...ORIGINAL_TIMED,
		endDate: '2026-03-05',
		startTime: '09:00',
		endTime: '10:00',
	};
	const next = updateEventFormDraft(multiDay, { endTime: '11:00' }, multiDay);
	assert.strictEqual(next.endDate, '2026-03-05');
});

void test('hasLinkedCardNote recognizes both markdown links and wikilinks in timelinkCard', () => {
	const createApp = (cardValue: string | undefined, resolved: boolean) => {
		const eventFile = new TFile();
		eventFile.path = 'Events/Meeting.md';
		eventFile.basename = 'Meeting';
		const cardFile = new TFile();
		cardFile.path = 'Cards/Task.md';
		cardFile.basename = 'Task';

		return {
			vault: {
				getAbstractFileByPath: (path: string) => (path === eventFile.path ? eventFile : null),
			},
			metadataCache: {
				getFileCache: (file: TFile) =>
					file === eventFile ? { frontmatter: cardValue ? { timelinkCard: cardValue } : {} } : null,
				getFirstLinkpathDest: (linkPath: string) =>
					resolved && linkPath === 'Cards/Task.md' ? cardFile : null,
			},
		};
	};

	const location = { file: { path: 'Events/Meeting.md' }, lineNumber: undefined };
	assert.strictEqual(
		hasLinkedCardNote(createApp('[Task](Cards/Task.md)', true) as never, location),
		true,
	);
	assert.strictEqual(
		hasLinkedCardNote(createApp('[[Cards/Task.md|Task]]', true) as never, location),
		true,
	);
	assert.strictEqual(
		hasLinkedCardNote(createApp('[Task](Cards/Task.md)', false) as never, location),
		false,
	);
});

void test('createEventInteractionHandlers prevents concurrent Save and Delete while the other is in flight', async () => {
	const segment = {
		id: 'evt-1',
		event: {
			title: 'Meeting',
			allDay: true,
			date: '2026-03-02',
			taskEvent: false,
		},
		location: { file: { path: 'Events/Meeting.md' }, lineNumber: undefined },
		start: '2026-03-02',
		end: '2026-03-02',
		span: 1,
		startIndex: 0,
		endIndex: 0,
	};
	let modal: EventModalState | null = buildEventModalState(segment);
	let createModal: CreateEventState | null = null;
	let releaseDelete: () => void = () => undefined;
	let releaseSave: () => void = () => undefined;
	let saveCalls = 0;
	let deleteCalls = 0;

	const handlers = createEventInteractionHandlers({
		modal,
		getModal: () => modal,
		setModal: (next) => {
			modal = next;
		},
		createModal,
		getCreateModal: () => createModal,
		setCreateModal: (next) => {
			createModal = next;
		},
		selectionIsSelecting: false,
		endSelection: () => undefined,
		isResizingRef: { current: false },
		onSaveEvent: () => {
			saveCalls += 1;
			return new Promise<void>((resolve) => {
				releaseSave = resolve;
			});
		},
		onCreateEvent: () => undefined,
		onDeleteEvent: () => {
			deleteCalls += 1;
			return new Promise<void>((resolve) => {
				releaseDelete = resolve;
			});
		},
		onOpenNote: () => undefined,
		notice: () => undefined,
	});

	const draft: EventDraft = {
		title: 'Updated meeting',
		date: '2026-03-02',
		allDay: true,
		taskEvent: false,
		isCompleted: false,
		startTime: '',
		endTime: '',
		color: '',
	};

	handlers.handleModalDelete();
	await Promise.resolve();
	handlers.handleModalSave(draft);
	assert.strictEqual(deleteCalls, 1);
	assert.strictEqual(saveCalls, 0);

	releaseDelete();
	await Promise.resolve();
	await Promise.resolve();
	modal = buildEventModalState(segment);

	handlers.handleModalSave(draft);
	handlers.handleModalDelete();
	assert.strictEqual(saveCalls, 1);
	assert.strictEqual(deleteCalls, 1);
	releaseSave();
	await Promise.resolve();
});

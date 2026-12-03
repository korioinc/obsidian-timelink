import type { KanbanBoard } from '../types.ts';
import { KanbanRoot } from '../view/KanbanRoot.tsx';
import type { App } from 'obsidian';
import { assert, beforeEach, test, vi } from 'vitest';

const kanbanHookHarness = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as Array<{ current: unknown }>,
	cursor: 0,
	reset() {
		this.states.length = 0;
		this.refs.length = 0;
		this.cursor = 0;
	},
}));

vi.mock('preact/hooks', () => ({
	useState: <T>(initial: T | (() => T)) => {
		const index = kanbanHookHarness.cursor++;
		if (!(index in kanbanHookHarness.states)) {
			kanbanHookHarness.states[index] =
				typeof initial === 'function' ? (initial as () => T)() : initial;
		}
		return [
			kanbanHookHarness.states[index] as T,
			(next: T | ((prev: T) => T)) => {
				const prev = kanbanHookHarness.states[index] as T;
				kanbanHookHarness.states[index] =
					typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
			},
		] as const;
	},
	useRef: <T>(initialValue: T) => {
		const index = kanbanHookHarness.cursor++;
		if (!(index in kanbanHookHarness.refs)) {
			kanbanHookHarness.refs[index] = { current: initialValue };
		}
		return kanbanHookHarness.refs[index] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useEffect: () => undefined,
}));

type ElementVNode = {
	props: {
		className?: string;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

const createBoard = (): KanbanBoard => ({
	lanes: [
		{
			id: 'lane-1',
			title: 'Todo',
			cards: [{ id: 'card-1', title: 'Task 1' }],
		},
	],
	settings: {},
});

const renderRoot = (viewMode: 'board' | 'table' | 'list'): ElementVNode => {
	kanbanHookHarness.reset();
	return KanbanRoot({
		markdownContext: {
			app: {} as App,
			sourcePath: 'Board.md',
		},
		board: createBoard(),
		viewMode,
		showAddLaneForm: false,
		addLaneAnchorRect: null,
		addLaneAnchorEl: null,
		cardHasEventById: new Map(),
		onCloseAddLaneForm: () => undefined,
		onAddLane: () => Promise.resolve(),
		onCreateNoteFromCard: () => undefined,
		onCopyCardLink: () => undefined,
		onCreateEventFromCard: () => undefined,
		onRemoveLane: () => Promise.resolve(),
		onReorderLanes: () => Promise.resolve(),
		onAddCard: () => Promise.resolve(),
		onUpdateLaneTitle: () => Promise.resolve(),
		onRemoveCard: () => Promise.resolve(),
		onUpdateCardTitle: () => Promise.resolve(),
		onMoveCard: () => Promise.resolve(),
		onMoveCardFromOtherBoard: () => Promise.resolve(),
	});
};

beforeEach(() => {
	kanbanHookHarness.reset();
});

void test('KanbanRoot uses h-full only in board mode and min-h-full in list and table modes', () => {
	const boardClasses = getClassTokens(renderRoot('board').props.className);
	assert.include(boardClasses, 'h-full');
	assert.notInclude(boardClasses, 'min-h-full');

	for (const mode of ['list', 'table'] as const) {
		const modeClasses = getClassTokens(renderRoot(mode).props.className);
		assert.include(modeClasses, 'min-h-full');
		assert.notInclude(modeClasses, 'h-full');
	}
});

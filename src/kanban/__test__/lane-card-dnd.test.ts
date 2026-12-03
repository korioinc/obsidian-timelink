import { useLaneCardDnd } from '../hooks/use-lane-card-dnd.ts';
import { clearActiveCardDrag, getActiveCardDrag, setActiveCardDrag } from '../utils/card-dnd.ts';
import type { TargetedDragEvent } from 'preact';
import { afterEach, assert, test, vi } from 'vitest';

const hookHarness = vi.hoisted(() => ({
	active: false,
	refIndex: 0,
	effectIndex: 0,
	refs: [] as Array<{ current: unknown }>,
	pendingEffects: [] as Array<{
		index: number;
		effect: () => void | (() => void);
		deps?: unknown[];
	}>,
	effects: [] as Array<{ deps?: unknown[]; cleanup?: () => void }>,
	reset() {
		this.active = false;
		this.refIndex = 0;
		this.effectIndex = 0;
		this.refs.length = 0;
		this.pendingEffects.length = 0;
		this.effects.length = 0;
	},
	beginRender() {
		this.active = true;
		this.refIndex = 0;
		this.effectIndex = 0;
		this.pendingEffects.length = 0;
	},
	flushEffects() {
		for (const next of this.pendingEffects) {
			const prev = this.effects[next.index];
			const depsChanged =
				!prev ||
				!prev.deps ||
				!next.deps ||
				prev.deps.length !== next.deps.length ||
				prev.deps.some((dep, idx) => !Object.is(dep, next.deps?.[idx]));
			if (depsChanged) {
				prev?.cleanup?.();
				const cleanup = next.effect();
				this.effects[next.index] = {
					deps: next.deps,
					cleanup: typeof cleanup === 'function' ? cleanup : undefined,
				};
			}
		}
		this.pendingEffects.length = 0;
	},
	unmount() {
		for (const entry of this.effects) {
			entry?.cleanup?.();
		}
		this.reset();
	},
}));

vi.mock('preact/hooks', () => ({
	useRef: <T>(initial: T) => {
		if (!hookHarness.active) return { current: initial };
		const idx = hookHarness.refIndex;
		hookHarness.refIndex += 1;
		if (!hookHarness.refs[idx]) {
			hookHarness.refs[idx] = { current: initial };
		}
		return hookHarness.refs[idx] as { current: T };
	},
	useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
	useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
		if (!hookHarness.active) return undefined;
		const idx = hookHarness.effectIndex;
		hookHarness.effectIndex += 1;
		hookHarness.pendingEffects.push({ index: idx, effect, deps });
		return undefined;
	},
}));

type MockDataTransfer = {
	effectAllowed: string;
	store: Record<string, string>;
	getData: (type: string) => string;
	setData: (type: string, value: string) => void;
};

function createDataTransfer(): MockDataTransfer {
	return {
		effectAllowed: '',
		store: {},
		getData(type: string) {
			return this.store[type] ?? '';
		},
		setData(type: string, value: string) {
			this.store[type] = value;
		},
	};
}

function createHandlers() {
	return useLaneCardDnd({
		laneId: 'lane-a',
		laneTitle: 'Todo',
		sourcePath: 'board.md',
		listRef: { current: null },
		wrapperRef: { current: null },
		isInteractionLocked: false,
		onMoveCard: vi.fn(() => Promise.resolve()),
		onMoveCardFromOtherBoard: vi.fn(() => Promise.resolve()),
		onCardDragStart: vi.fn(),
		onCardDragEnd: vi.fn(),
	});
}

afterEach(() => {
	hookHarness.unmount();
	clearActiveCardDrag();
	vi.clearAllMocks();
});

void test('card drag start stops propagation while preparing internal drag payload', () => {
	const handlers = createHandlers();
	const dataTransfer = createDataTransfer();
	const stopPropagation = vi.fn();
	const classListAdd = vi.fn();

	handlers.handleCardDragStart(
		{
			stopPropagation,
			currentTarget: {
				classList: {
					add: classListAdd,
				},
			},
			dataTransfer,
		} as unknown as TargetedDragEvent<HTMLLIElement>,
		{
			id: 'card-1',
			title: 'Task',
		},
		2,
	);

	assert.strictEqual(stopPropagation.mock.calls.length, 1);
	assert.strictEqual(classListAdd.mock.calls[0]?.[0], 'opacity-40');
	assert.deepEqual(getActiveCardDrag(), {
		sourceBoardPath: 'board.md',
		cardId: 'card-1',
		fromLaneId: 'lane-a',
		fromLaneTitle: 'Todo',
		fromIndex: 2,
		title: 'Task',
		blockId: undefined,
		handled: false,
	});
});

void test('card drag end stops propagation before clearing internal drag state', () => {
	const handlers = createHandlers();
	const stopPropagation = vi.fn();
	const classListRemove = vi.fn();

	setActiveCardDrag({
		sourceBoardPath: 'board.md',
		cardId: 'card-1',
		fromLaneId: 'lane-a',
		fromIndex: 0,
		title: 'Task',
	});

	handlers.handleCardDragEnd(
		{
			stopPropagation,
			currentTarget: {
				classList: {
					remove: classListRemove,
				},
			},
		} as unknown as TargetedDragEvent<HTMLLIElement>,
		'card-1',
	);

	assert.strictEqual(stopPropagation.mock.calls.length, 1);
	assert.strictEqual(classListRemove.mock.calls[0]?.[0], 'opacity-40');
	assert.strictEqual(getActiveCardDrag(), null);
});

void test('mid-drag re-render with new onCardDragEnd callback does not cancel active drag', () => {
	const mockWindow = {
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	};
	const listRef = {
		current: {
			children: [],
			appendChild: vi.fn(),
			ownerDocument: {
				defaultView: mockWindow,
				createDocumentFragment: () => ({ appendChild: vi.fn() }),
			},
		} as unknown as HTMLUListElement,
	};
	const onMoveCard = vi.fn(() => Promise.resolve());
	const onMoveCardFromOtherBoard = vi.fn(() => Promise.resolve());
	const onCardDragStart = vi.fn();
	const onCardDragEnd1 = vi.fn();
	const onCardDragEnd2 = vi.fn();

	hookHarness.beginRender();
	const handlers1 = useLaneCardDnd({
		laneId: 'lane-a',
		laneTitle: 'Todo',
		sourcePath: 'board.md',
		listRef,
		wrapperRef: { current: null },
		isInteractionLocked: false,
		onMoveCard,
		onMoveCardFromOtherBoard,
		onCardDragStart,
		onCardDragEnd: onCardDragEnd1,
	});
	hookHarness.flushEffects();

	handlers1.handleCardDragStart(
		{
			stopPropagation: vi.fn(),
			currentTarget: { classList: { add: vi.fn(), remove: vi.fn() } },
			dataTransfer: createDataTransfer(),
		} as unknown as TargetedDragEvent<HTMLLIElement>,
		{ id: 'card-1', title: 'Task' },
		0,
	);
	assert.notStrictEqual(getActiveCardDrag(), null);

	hookHarness.beginRender();
	const handlers2 = useLaneCardDnd({
		laneId: 'lane-a',
		laneTitle: 'Todo',
		sourcePath: 'board.md',
		listRef,
		wrapperRef: { current: null },
		isInteractionLocked: false,
		onMoveCard,
		onMoveCardFromOtherBoard,
		onCardDragStart,
		onCardDragEnd: onCardDragEnd2,
	});
	hookHarness.flushEffects();

	assert.strictEqual(onCardDragEnd1.mock.calls.length, 0);
	assert.strictEqual(onCardDragEnd2.mock.calls.length, 0);
	assert.strictEqual(getActiveCardDrag()?.cardId, 'card-1');

	handlers2.handleCardDragEnd(
		{
			stopPropagation: vi.fn(),
			currentTarget: { classList: { remove: vi.fn() } },
		} as unknown as TargetedDragEvent<HTMLLIElement>,
		'card-1',
	);

	assert.strictEqual(onCardDragEnd1.mock.calls.length, 0);
	assert.strictEqual(onCardDragEnd2.mock.calls.length, 1);
	assert.strictEqual(getActiveCardDrag(), null);
});

import { LaneColumnHeader } from '../_components/LaneColumnHeader.tsx';
import { resolveAddLanePopoverStyle } from '../utils/popover-position.ts';
import { showCardMenu } from '../view/card-menu.ts';
import { syncHeaderButtons } from '../view/header-actions.ts';
import { buildReorderedLaneIds, showLaneMenu } from '../view/lane-menu.ts';
import { showMenuAtEventOrAnchor } from '../view/menu-position.ts';
import { type App, Menu, type MenuItem } from 'obsidian';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

const confirmationHarness = vi.hoisted(() => ({
	mockResult: { approved: false, toggleValue: false },
	calls: [] as Array<{ message: string }>,
}));

vi.mock('../../shared/view/confirmation-modal', () => ({
	requestConfirmationModal: (_app: App, options: { message: string }) => {
		confirmationHarness.calls.push({ message: options.message });
		return Promise.resolve(confirmationHarness.mockResult);
	},
}));

type RecordedMenuItem = {
	title: string;
	onClick?: () => unknown;
};

const setupMenuSpy = () => {
	const items: RecordedMenuItem[] = [];
	const showAtPositionCalls: Array<{ pos: { x: number; y: number }; doc: unknown }> = [];
	const showAtMouseEventCalls: unknown[] = [];
	let separatorCount = 0;

	const addItemSpy = vi.spyOn(Menu.prototype, 'addItem').mockImplementation(function (
		this: Menu,
		cb: (item: MenuItem) => unknown,
	) {
		const record: RecordedMenuItem = { title: '' };
		items.push(record);
		const item = {
			setTitle(title: string | DocumentFragment) {
				record.title = typeof title === 'string' ? title : '';
				return item;
			},
			setIcon() {
				return item;
			},
			setChecked() {
				return item;
			},
			onClick(callback: () => unknown) {
				record.onClick = callback;
				return item;
			},
		};
		cb(item as unknown as MenuItem);
		return this;
	});

	const addSeparatorSpy = vi.spyOn(Menu.prototype, 'addSeparator').mockImplementation(function (
		this: Menu,
	) {
		separatorCount += 1;
		return this;
	});

	const menuProto = Menu.prototype as unknown as {
		showAtPosition?: (pos: { x: number; y: number }, doc?: unknown) => Menu;
	};
	const hadShowAtPosition = Object.prototype.hasOwnProperty.call(menuProto, 'showAtPosition');
	const originalShowAtPosition = menuProto.showAtPosition;
	menuProto.showAtPosition = function (this: Menu, pos, doc) {
		showAtPositionCalls.push({ pos, doc });
		return this;
	};
	const showAtMouseEventSpy = vi
		.spyOn(Menu.prototype, 'showAtMouseEvent')
		.mockImplementation(function (this: Menu, event) {
			showAtMouseEventCalls.push(event);
			return this;
		});

	return {
		items,
		getSeparatorCount: () => separatorCount,
		resetSeparators: () => {
			separatorCount = 0;
		},
		showAtPositionCalls,
		showAtMouseEventCalls,
		restore: () => {
			addItemSpy.mockRestore();
			addSeparatorSpy.mockRestore();
			if (hadShowAtPosition) {
				menuProto.showAtPosition = originalShowAtPosition;
			} else {
				delete menuProto.showAtPosition;
			}
			showAtMouseEventSpy.mockRestore();
		},
	};
};

const createAnchorEl = () => {
	class MockMouseEvent {
		clientX: number;
		clientY: number;
		constructor(clientX: number, clientY: number) {
			this.clientX = clientX;
			this.clientY = clientY;
		}
		preventDefault() {}
		stopPropagation() {}
	}
	const doc = {
		defaultView: { MouseEvent: MockMouseEvent },
	};
	const anchorEl = {
		ownerDocument: doc,
		getBoundingClientRect: () => ({ left: 24, bottom: 80 }),
	} as unknown as HTMLElement;
	return { anchorEl, MockMouseEvent, doc };
};

type ElementVNode = {
	type: unknown;
	props?: {
		className?: string;
		role?: string;
		'aria-label'?: string;
		'data-lane-title-input'?: string;
		children?: unknown;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

const findAllVNodes = (
	node: unknown,
	predicate: (candidate: ElementVNode) => boolean,
): ElementVNode[] => {
	if (!node || typeof node !== 'object') return [];
	if (Array.isArray(node)) {
		return node.flatMap((item) => findAllVNodes(item, predicate));
	}
	const element = node as ElementVNode;
	const matches = predicate(element) ? [element] : [];
	if (element.props && 'children' in element.props) {
		matches.push(...findAllVNodes(element.props.children, predicate));
	}
	return matches;
};

beforeEach(() => {
	confirmationHarness.mockResult = { approved: false, toggleValue: false };
	confirmationHarness.calls.length = 0;
});

afterEach(() => {
	vi.restoreAllMocks();
});

void test('buildReorderedLaneIds swaps adjacent lane IDs and rejects edges or unknown IDs', () => {
	const lanes = ['todo', 'doing', 'done'];
	assert.strictEqual(buildReorderedLaneIds(lanes, 'todo', 'prev'), null);
	assert.deepEqual(buildReorderedLaneIds(lanes, 'todo', 'next'), ['doing', 'todo', 'done']);
	assert.deepEqual(buildReorderedLaneIds(lanes, 'doing', 'prev'), ['doing', 'todo', 'done']);
	assert.deepEqual(buildReorderedLaneIds(lanes, 'doing', 'next'), ['todo', 'done', 'doing']);
	assert.strictEqual(buildReorderedLaneIds(lanes, 'done', 'next'), null);
	assert.strictEqual(buildReorderedLaneIds(lanes, 'missing', 'next'), null);
});

void test('resolveAddLanePopoverStyle handles mobile stretching, 480px boundary, clamping, and null/negative anchors', () => {
	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: 44, right: 360 }, 375), {
		top: '52px',
		left: '12px',
		right: '12px',
	});

	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: 44, right: 120 }, 1024), {
		top: '52px',
		right: '692px',
		maxWidth: 'calc(100vw - 704px)',
	});

	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: 44, right: 350 }, 360), {
		top: '52px',
		left: '12px',
		right: '12px',
	});

	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: 44, right: 40 }, 480), {
		top: '52px',
		right: '148px',
		maxWidth: 'calc(100vw - 160px)',
	});

	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: 44, right: 980 }, 1024), {
		top: '52px',
		right: '44px',
		maxWidth: 'calc(100vw - 56px)',
	});

	assert.deepEqual(resolveAddLanePopoverStyle({ bottom: -20, right: 120 }, 1024), {
		top: '12px',
		right: '692px',
		maxWidth: 'calc(100vw - 704px)',
	});

	assert.deepEqual(resolveAddLanePopoverStyle(null, 0), {
		top: '16px',
		right: '24px',
		maxWidth: 'calc(100vw - 36px)',
	});
});

void test('showCardMenu enforces edge/single-lane movement guards and passes Infinity across lanes', () => {
	const spy = setupMenuSpy();
	const { anchorEl, MockMouseEvent, doc } = createAnchorEl();
	const onMoveCard = vi.fn(() => Promise.resolve());

	try {
		const zeroMouseEvent = new MockMouseEvent(0, 0) as unknown as MouseEvent;
		showCardMenu({
			app: {} as App,
			event: zeroMouseEvent,
			anchorEl,
			sourcePath: 'Boards/Board.md',
			cardId: 'card-2',
			title: 'Middle task',
			laneId: 'doing',
			cardIndex: 1,
			laneCardCount: 3,
			lanes: [
				{ id: 'todo', title: 'Todo' },
				{ id: 'doing', title: 'Doing' },
				{ id: 'done', title: 'Done' },
			],
			onStartEdit: () => undefined,
			onCreateNoteFromCard: () => undefined,
			onCopyCardLink: () => undefined,
			onCreateEventFromCard: () => undefined,
			onRemoveCard: () => Promise.resolve(),
			onMoveCard,
		});

		assert.strictEqual(spy.showAtMouseEventCalls.length, 0);
		assert.deepEqual(spy.showAtPositionCalls, [{ pos: { x: 24, y: 80 }, doc }]);
		assert.strictEqual(spy.getSeparatorCount(), 2);

		const titles = spy.items.map((item) => item.title);
		assert.includeMembers(titles, [
			'Move card up',
			'Move card down',
			'Move to Todo',
			'Move to Done',
		]);
		assert.notInclude(titles, 'Move to Doing');

		spy.items.find((item) => item.title === 'Move card up')?.onClick?.();
		spy.items.find((item) => item.title === 'Move card down')?.onClick?.();
		spy.items.find((item) => item.title === 'Move to Done')?.onClick?.();

		assert.deepEqual(onMoveCard.mock.calls, [
			['card-2', 'doing', 0],
			['card-2', 'doing', 2],
			['card-2', 'done', Infinity],
		]);

		// First card in multi-card lane omits Move card up; last card omits Move card down.
		spy.items.length = 0;
		showCardMenu({
			app: {} as App,
			event: zeroMouseEvent,
			anchorEl,
			sourcePath: 'Boards/Board.md',
			cardId: 'card-1',
			title: 'First task',
			laneId: 'doing',
			cardIndex: 0,
			laneCardCount: 3,
			lanes: [{ id: 'doing', title: 'Doing' }],
			onStartEdit: () => undefined,
			onCreateNoteFromCard: () => undefined,
			onCopyCardLink: () => undefined,
			onCreateEventFromCard: () => undefined,
			onRemoveCard: () => Promise.resolve(),
			onMoveCard,
		});
		assert.notInclude(
			spy.items.map((item) => item.title),
			'Move card up',
		);
		assert.include(
			spy.items.map((item) => item.title),
			'Move card down',
		);

		spy.items.length = 0;
		showCardMenu({
			app: {} as App,
			event: zeroMouseEvent,
			anchorEl,
			sourcePath: 'Boards/Board.md',
			cardId: 'card-3',
			title: 'Last task',
			laneId: 'doing',
			cardIndex: 2,
			laneCardCount: 3,
			lanes: [{ id: 'doing', title: 'Doing' }],
			onStartEdit: () => undefined,
			onCreateNoteFromCard: () => undefined,
			onCopyCardLink: () => undefined,
			onCreateEventFromCard: () => undefined,
			onRemoveCard: () => Promise.resolve(),
			onMoveCard,
		});
		assert.include(
			spy.items.map((item) => item.title),
			'Move card up',
		);
		assert.notInclude(
			spy.items.map((item) => item.title),
			'Move card down',
		);

		// Single card in single-lane board emits no movement items and only one separator before Delete card.
		spy.items.length = 0;
		spy.resetSeparators();
		showCardMenu({
			app: {} as App,
			event: zeroMouseEvent,
			anchorEl,
			sourcePath: 'Boards/Board.md',
			cardId: 'card-only',
			title: 'Sole task',
			laneId: 'doing',
			cardIndex: 0,
			laneCardCount: 1,
			lanes: [{ id: 'doing', title: 'Doing' }],
			onStartEdit: () => undefined,
			onCreateNoteFromCard: () => undefined,
			onCopyCardLink: () => undefined,
			onCreateEventFromCard: () => undefined,
			onRemoveCard: () => Promise.resolve(),
			onMoveCard,
		});
		assert.strictEqual(spy.getSeparatorCount(), 1);
		assert.deepEqual(
			spy.items.map((item) => item.title),
			[
				'Edit card',
				'New note from card',
				'Copy link to card',
				'Create event from card',
				'Delete card',
			],
		);
	} finally {
		spy.restore();
	}
});

void test('showLaneMenu renders reorder labels, invokes callbacks, and confirms Delete list', async () => {
	const spy = setupMenuSpy();
	const { anchorEl, MockMouseEvent } = createAnchorEl();
	const onStartEditTitle = vi.fn();
	const onReorderLanes = vi.fn(() => Promise.resolve());
	const onRemoveLane = vi.fn(() => Promise.resolve());

	try {
		const tapEvent = new MockMouseEvent(120, 48) as unknown as MouseEvent;
		showLaneMenu({
			app: {} as App,
			event: tapEvent,
			anchorEl,
			laneId: 'doing',
			laneTitle: 'Doing',
			laneIds: ['todo', 'doing', 'done'],
			isListView: false,
			onStartEditTitle,
			onReorderLanes,
			onRemoveLane,
		});

		assert.strictEqual(spy.showAtMouseEventCalls.length, 1);
		assert.deepEqual(
			spy.items.map((item) => item.title),
			['Rename list', 'Move list left', 'Move list right', 'Delete list'],
		);

		spy.items.find((item) => item.title === 'Rename list')?.onClick?.();
		spy.items.find((item) => item.title === 'Move list left')?.onClick?.();
		assert.strictEqual(onStartEditTitle.mock.calls.length, 1);
		assert.deepEqual(onReorderLanes.mock.calls, [[['doing', 'todo', 'done']]]);

		// Cancelled confirmation does not remove lane; approved confirmation removes lane.
		confirmationHarness.mockResult = { approved: false, toggleValue: false };
		spy.items.find((item) => item.title === 'Delete list')?.onClick?.();
		await Promise.resolve();
		assert.strictEqual(confirmationHarness.calls.length, 1);
		assert.strictEqual(onRemoveLane.mock.calls.length, 0);

		confirmationHarness.mockResult = { approved: true, toggleValue: false };
		spy.items.find((item) => item.title === 'Delete list')?.onClick?.();
		await Promise.resolve();
		await Promise.resolve();
		assert.deepEqual(onRemoveLane.mock.calls, [['doing']]);

		spy.items.length = 0;
		showLaneMenu({
			app: {} as App,
			event: tapEvent,
			anchorEl,
			laneId: 'todo',
			laneTitle: 'Todo',
			laneIds: ['todo', 'doing', 'done'],
			isListView: true,
			onStartEditTitle,
			onReorderLanes,
			onRemoveLane,
		});
		assert.deepEqual(
			spy.items.map((item) => item.title),
			['Rename list', 'Move list down', 'Delete list'],
		);
	} finally {
		spy.restore();
	}
});

void test('showMenuAtEventOrAnchor handles popout elements, target fallback, and unanchored KeyboardEvent', () => {
	const spy = setupMenuSpy();
	class PopoutHTMLElement {
		ownerDocument: unknown;
		getBoundingClientRect() {
			return { left: 32, bottom: 72 };
		}
	}
	class PopoutMouseEvent {
		clientX: number;
		clientY: number;
		currentTarget: unknown;
		target: unknown;
		constructor(clientX: number, clientY: number, currentTarget: unknown, target: unknown = null) {
			this.clientX = clientX;
			this.clientY = clientY;
			this.currentTarget = currentTarget;
			this.target = target;
		}
	}

	const popoutDoc = {
		defaultView: {
			HTMLElement: PopoutHTMLElement,
			MouseEvent: PopoutMouseEvent,
		},
	};
	const popoutAnchor = new PopoutHTMLElement();
	popoutAnchor.ownerDocument = popoutDoc;

	try {
		const menu = new Menu();
		const zeroCoordEvent = new PopoutMouseEvent(0, 0, popoutAnchor) as unknown as MouseEvent;
		showMenuAtEventOrAnchor(menu, zeroCoordEvent);
		assert.strictEqual(spy.showAtMouseEventCalls.length, 0);
		assert.deepEqual(spy.showAtPositionCalls, [{ pos: { x: 32, y: 72 }, doc: popoutDoc }]);

		// Falls back to event.target when currentTarget is missing.
		const targetOnlyEvent = new PopoutMouseEvent(0, 0, null, popoutAnchor) as unknown as MouseEvent;
		showMenuAtEventOrAnchor(menu, targetOnlyEvent);
		assert.strictEqual(spy.showAtPositionCalls.length, 2);

		// Unanchored KeyboardEvent never invokes showAtMouseEvent.
		showMenuAtEventOrAnchor(menu, { key: 'Enter' } as unknown as KeyboardEvent);
		assert.strictEqual(spy.showAtMouseEventCalls.length, 0);

		const tapEvent = new PopoutMouseEvent(120, 48, popoutAnchor) as unknown as MouseEvent;
		showMenuAtEventOrAnchor(menu, tapEvent);
		assert.strictEqual(spy.showAtMouseEventCalls.length, 1);

		// Header Board view button passes its element reference for zero-coordinate fallback.
		const boardViewCallbacks: Array<(evt: MouseEvent) => void> = [];
		class HeaderActionElement extends PopoutHTMLElement {
			parentElement = null;
			classList = { add: () => undefined, remove: () => undefined };
			setAttribute() {}
			remove() {}
			querySelector() {
				return null;
			}
			appendChild() {}
		}
		const headerButton = new HeaderActionElement();
		headerButton.ownerDocument = popoutDoc;
		syncHeaderButtons({
			containerEl: { querySelector: () => null } as unknown as HTMLElement,
			actionButtons: {},
			settings: undefined,
			boardColor: undefined,
			isAddLaneFormOpen: false,
			addAction: (_icon, title, cb) => {
				if (title === 'Board view') {
					boardViewCallbacks.push(cb);
					return headerButton as unknown as HTMLElement;
				}
				const genericEl = new HeaderActionElement();
				genericEl.ownerDocument = {
					...popoutDoc,
					createElement: () => ({
						className: '',
						setCssProps: () => undefined,
					}),
				};
				return genericEl as unknown as HTMLElement;
			},
			onOpenBoardSettings: () => undefined,
			onOpenMarkdown: () => undefined,
			onOpenAddLaneForm: () => undefined,
			onCloseAddLaneForm: () => undefined,
			getViewMode: () => 'board',
			onSetView: () => undefined,
		});
		const openBoardView = boardViewCallbacks[0];
		assert.isDefined(openBoardView);
		openBoardView?.(new PopoutMouseEvent(0, 0, null) as unknown as MouseEvent);
		assert.strictEqual(spy.showAtPositionCalls.length, 3);
	} finally {
		spy.restore();
	}
});

void test('LaneColumnHeader truncates long titles and applies Obsidian-safe icon button classes', () => {
	const baseProps = {
		app: {} as App,
		laneId: 'doing',
		laneTitle: 'Very long mobile lane title that should truncate cleanly',
		laneIds: ['todo', 'doing', 'done'],
		isListView: false,
		cardCount: 3,
		dragHandleRef: { current: null },
		isCollapsed: false,
		onToggleCollapsed: () => undefined,
		draftLaneTitle: 'Draft title',
		setDraftLaneTitle: () => undefined,
		onStartEditTitle: () => undefined,
		onSubmitLaneTitle: () => Promise.resolve(),
		onCancelLaneTitle: () => undefined,
		onReorderLanes: () => Promise.resolve(),
		onRemoveLane: () => Promise.resolve(),
	};

	const displayRoot = LaneColumnHeader({
		...baseProps,
		isEditingTitle: false,
	});

	const titleButton = findAllVNodes(
		displayRoot,
		(vnode) =>
			vnode.type === 'div' &&
			vnode.props?.role === 'button' &&
			!vnode.props['aria-label']?.startsWith('Drag'),
	)[0];
	assert.isDefined(titleButton);
	const titleClasses = getClassTokens(titleButton?.props?.className);
	assert.includeMembers(titleClasses, ['min-w-0', 'flex-1', 'truncate']);

	const actionWrapper = findAllVNodes(
		displayRoot,
		(vnode) => vnode.type === 'div' && getClassTokens(vnode.props?.className).includes('ml-auto'),
	)[0];
	assert.isDefined(actionWrapper);
	assert.includeMembers(getClassTokens(actionWrapper?.props?.className), [
		'shrink-0',
		'items-center',
	]);

	const displayButtons = findAllVNodes(displayRoot, (vnode) => vnode.type === 'button');
	assert.deepEqual(
		displayButtons.map((button) => button.props?.['aria-label']),
		[
			'Collapse list',
			'List options for Very long mobile lane title that should truncate cleanly',
			'Delete list Very long mobile lane title that should truncate cleanly',
		],
	);
	for (const button of displayButtons) {
		assert.includeMembers(getClassTokens(button.props?.className), [
			'timelink-icon-btn',
			'timelink-icon-btn--compact-desktop',
			'shrink-0',
		]);
	}

	const editRoot = LaneColumnHeader({
		...baseProps,
		isEditingTitle: true,
	});
	const titleInput = findAllVNodes(
		editRoot,
		(vnode) => vnode.type === 'input' && vnode.props?.['data-lane-title-input'] === 'true',
	)[0];
	assert.isDefined(titleInput);
	assert.includeMembers(getClassTokens(titleInput?.props?.className), ['min-w-0', 'flex-1']);
	assert.notInclude(getClassTokens(titleInput?.props?.className), 'w-full');

	const editButtons = findAllVNodes(editRoot, (vnode) => vnode.type === 'button');
	const saveButton = editButtons.find((button) => button.props?.['aria-label'] === 'Save title');
	const cancelButton = editButtons.find((button) => button.props?.['aria-label'] === 'Cancel');
	assert.isDefined(saveButton);
	assert.isDefined(cancelButton);
	assert.includeMembers(getClassTokens(saveButton?.props?.className), [
		'timelink-icon-btn',
		'timelink-icon-btn--compact-desktop',
		'timelink-icon-btn--normal',
	]);
	assert.includeMembers(getClassTokens(cancelButton?.props?.className), [
		'timelink-icon-btn',
		'timelink-icon-btn--compact-desktop',
	]);
});

import {
	clearActiveCardDrag,
	getActiveCardDrag,
	getObsidianDraggable,
	markActiveCardDragHandled,
	parseCardDragPayload,
	readOrderByDataAttr,
	reconcileBoardDomOrder,
	setActiveCardDrag,
	writeCardDragPayload,
	type CrossBoardCardMovePayload,
} from '../utils/card-dnd.ts';
import { assert, test } from 'vitest';

type MockDataTransfer = {
	effectAllowed: string;
	types: string[];
	store: Record<string, string>;
	getData: (type: string) => string;
	setData: (type: string, value: string) => void;
};

function createDataTransfer(types: string[] = []): MockDataTransfer {
	return {
		effectAllowed: '',
		types,
		store: {},
		getData(type: string) {
			return this.store[type] ?? '';
		},
		setData(type: string, value: string) {
			this.store[type] = value;
			if (!this.types.includes(type)) {
				this.types.push(type);
			}
		},
	};
}

const payload = {
	sourceBoardPath: 'board-a.md',
	cardId: 'card-1',
	fromLaneId: 'lane-a',
	fromIndex: 0,
	title: 'Task',
	blockId: 'abc123',
};

void test('writeCardDragPayload + parseCardDragPayload roundtrip with mime payload', () => {
	clearActiveCardDrag();
	const dataTransfer = createDataTransfer();
	writeCardDragPayload(dataTransfer as unknown as DataTransfer, payload);
	const parsed = parseCardDragPayload(dataTransfer as unknown as DataTransfer);
	assert.deepEqual(parsed, payload);
	assert.strictEqual(dataTransfer.effectAllowed, 'copyMove');
});

void test('parseCardDragPayload falls back to active drag payload when protected transfer advertises card mime', () => {
	clearActiveCardDrag();
	setActiveCardDrag(payload);
	const dataTransfer = createDataTransfer(['application/x-timelink-card']);
	const parsed = parseCardDragPayload(dataTransfer as unknown as DataTransfer);
	assert.deepEqual(parsed, payload);
});

void test('parseCardDragPayload ignores active drag payload when transfer lacks internal card mime', () => {
	clearActiveCardDrag();
	setActiveCardDrag(payload);
	assert.strictEqual(parseCardDragPayload(createDataTransfer([]) as unknown as DataTransfer), null);
	assert.strictEqual(
		parseCardDragPayload(createDataTransfer(['text/plain']) as unknown as DataTransfer),
		null,
	);
});

void test('markActiveCardDragHandled updates active state only for matching payload', () => {
	clearActiveCardDrag();
	setActiveCardDrag(payload);
	markActiveCardDragHandled(payload);
	assert.strictEqual(getActiveCardDrag()?.handled, true);

	setActiveCardDrag(payload);
	markActiveCardDragHandled({ ...payload, cardId: 'card-2' });
	assert.strictEqual(getActiveCardDrag()?.handled, false);
});

void test('readOrderByDataAttr extracts stable order by dataset key', () => {
	const container = {
		children: [
			{ dataset: { laneId: 'lane-a' } },
			{ dataset: {} },
			{ dataset: { laneId: 'lane-b' } },
		],
	} as unknown as HTMLElement;

	assert.deepEqual(readOrderByDataAttr(container, 'laneId'), ['lane-a', 'lane-b']);
});

void test('reconcileBoardDomOrder restores lane and cross-lane card DOM nodes after rolled-back drop', () => {
	type FakeNode = {
		tagName: string;
		dataset: Record<string, string>;
		parent: FakeContainer | null;
		getAttribute: (name: string) => string | null;
		remove: () => void;
	};
	type FakeContainer = FakeNode & {
		children: FakeNode[];
		ownerDocument: {
			createDocumentFragment: () => {
				children: FakeNode[];
				appendChild: (node: FakeNode) => void;
			};
		};
		appendChild: (node: FakeNode | { children: FakeNode[] }) => void;
		querySelectorAll: (selector: string) => FakeNode[];
	};

	const fragmentFactory = () => {
		const frag = {
			children: [] as FakeNode[],
			appendChild(node: FakeNode) {
				node.remove();
				frag.children.push(node);
			},
		};
		return frag;
	};

	const createElement = (tagName: string, attrs: Record<string, string> = {}): FakeContainer => {
		const el: FakeContainer = {
			tagName,
			dataset: {
				...(attrs['data-lane-id'] ? { laneId: attrs['data-lane-id'] } : {}),
				...(attrs['data-card-id'] ? { cardId: attrs['data-card-id'] } : {}),
			},
			parent: null,
			children: [],
			ownerDocument: { createDocumentFragment: fragmentFactory },
			getAttribute(name: string) {
				return attrs[name] ?? null;
			},
			remove() {
				if (!el.parent) return;
				el.parent.children = el.parent.children.filter((child) => child !== el);
				el.parent = null;
			},
			appendChild(child: FakeNode | { children: FakeNode[] }) {
				if (!('tagName' in child)) {
					[...child.children].forEach((nested) => el.appendChild(nested));
					return;
				}
				child.remove();
				child.parent = el;
				el.children.push(child);
			},
			querySelectorAll(selector: string) {
				const matched: FakeNode[] = [];
				const visit = (node: FakeContainer) => {
					for (const child of node.children) {
						if (selector === 'ul[data-lane-id]') {
							if (child.tagName === 'UL' && child.getAttribute('data-lane-id')) {
								matched.push(child);
							}
						} else if (selector === '[data-lane-id]') {
							if (child.getAttribute('data-lane-id')) matched.push(child);
						} else if (selector === '[data-card-id]') {
							if (child.getAttribute('data-card-id')) matched.push(child);
						}
						if ('children' in child) {
							visit(child as FakeContainer);
						}
					}
				};
				visit(el);
				return matched;
			},
		};
		return el;
	};

	const wrapper = createElement('DIV');
	const laneA = createElement('DIV', { 'data-lane-id': 'lane-a' });
	const listA = createElement('UL', { 'data-lane-id': 'lane-a' });
	const card1 = createElement('LI', { 'data-card-id': 'card-1' });
	const card2 = createElement('LI', { 'data-card-id': 'card-2' });
	listA.appendChild(card1);
	listA.appendChild(card2);
	laneA.appendChild(listA);

	const laneB = createElement('DIV', { 'data-lane-id': 'lane-b' });
	const listB = createElement('UL', { 'data-lane-id': 'lane-b' });
	const card3 = createElement('LI', { 'data-card-id': 'card-3' });
	listB.appendChild(card3);
	laneB.appendChild(listB);

	// Simulate pre-persist DnD DOM mutations: lane-b moved before lane-a, and card-1 moved into listB.
	wrapper.appendChild(laneB);
	wrapper.appendChild(laneA);
	listB.appendChild(card1);

	reconcileBoardDomOrder(wrapper as unknown as HTMLElement, {
		lanes: [
			{ id: 'lane-a', cards: [{ id: 'card-1' }, { id: 'card-2' }] },
			{ id: 'lane-b', cards: [{ id: 'card-3' }] },
		],
	});

	assert.deepEqual(
		wrapper.children.map((node) => node.getAttribute('data-lane-id')),
		['lane-a', 'lane-b'],
	);
	assert.deepEqual(
		listA.children.map((node) => node.getAttribute('data-card-id')),
		['card-1', 'card-2'],
	);
	assert.deepEqual(
		listB.children.map((node) => node.getAttribute('data-card-id')),
		['card-3'],
	);
});

void test('parseCardDragPayload validates bounds, required identifiers, and blockId format', () => {
	clearActiveCardDrag();
	const parseStamped = (candidate: Record<string, unknown>) => {
		const seed = createDataTransfer();
		writeCardDragPayload(seed as unknown as DataTransfer, payload);
		const stamped = JSON.parse(seed.getData('application/x-timelink-card')) as Record<
			string,
			unknown
		>;
		const dataTransfer = createDataTransfer();
		dataTransfer.setData(
			'application/x-timelink-card',
			JSON.stringify({ ...candidate, sessionToken: stamped.sessionToken }),
		);
		return parseCardDragPayload(dataTransfer as unknown as DataTransfer);
	};

	assert.strictEqual(parseStamped({ ...payload, fromIndex: -1 }), null);
	assert.strictEqual(parseStamped({ ...payload, fromIndex: 1.5 }), null);
	assert.strictEqual(parseStamped({ ...payload, fromIndex: 'NaN' }), null);
	assert.strictEqual(parseStamped({ ...payload, sourceBoardPath: '' }), null);
	assert.strictEqual(parseStamped({ ...payload, cardId: '' }), null);
	assert.strictEqual(parseStamped({ ...payload, fromLaneId: '' }), null);

	const withUnsafeBlockId = parseStamped({ ...payload, blockId: 'bad block!' });
	assert.deepEqual(withUnsafeBlockId, { ...payload, blockId: undefined });

	const withSafeBlockId = parseStamped({ ...payload, blockId: 'Valid_id-9' });
	assert.deepEqual(withSafeBlockId, { ...payload, blockId: 'Valid_id-9' });
});

void test('writeCardDragPayload + parseCardDragPayload preserves checked and fromLaneTitle without leaking token', () => {
	clearActiveCardDrag();
	const richPayload: CrossBoardCardMovePayload = {
		...payload,
		fromLaneTitle: 'Done',
		checked: true,
	};
	const dataTransfer = createDataTransfer();
	writeCardDragPayload(dataTransfer as unknown as DataTransfer, richPayload);
	const parsed = parseCardDragPayload(dataTransfer as unknown as DataTransfer);
	assert.deepEqual(parsed, richPayload);
	assert.strictEqual('sessionToken' in (parsed as Record<string, unknown>), false);
});

void test('parseCardDragPayload rejects unauthenticated text/plain and forged MIME payloads', () => {
	clearActiveCardDrag();
	const textTransfer = createDataTransfer();
	textTransfer.setData('text/plain', `timelink-card:${JSON.stringify(payload)}`);
	assert.strictEqual(parseCardDragPayload(textTransfer as unknown as DataTransfer), null);

	const forgedMimeTransfer = createDataTransfer();
	forgedMimeTransfer.setData(
		'application/x-timelink-card',
		JSON.stringify({ ...payload, sessionToken: 'forged-token' }),
	);
	assert.strictEqual(parseCardDragPayload(forgedMimeTransfer as unknown as DataTransfer), null);

	for (const nonObjectJson of ['null', '[1,2]', '"string"', '123']) {
		const nonObjectTransfer = createDataTransfer();
		nonObjectTransfer.setData('application/x-timelink-card', nonObjectJson);
		assert.strictEqual(parseCardDragPayload(nonObjectTransfer as unknown as DataTransfer), null);
	}
});

void test('getObsidianDraggable validates runtime shapes and rejects malformed draggables', () => {
	const stubFileManager = { generateMarkdownLink: () => '' };
	assert.deepEqual(
		getObsidianDraggable({
			dragManager: { draggable: { type: 'file', file: { path: 'a.md', basename: 'a' } } },
			fileManager: stubFileManager,
		}),
		{ type: 'file', file: { path: 'a.md', basename: 'a' } },
	);
	assert.deepEqual(
		getObsidianDraggable({
			dragManager: {
				draggable: { type: 'files', files: [{ path: 'a.md', basename: 'a' }] },
			},
			fileManager: stubFileManager,
		}),
		{ type: 'files', files: [{ path: 'a.md', basename: 'a' }] },
	);
	assert.deepEqual(
		getObsidianDraggable({
			dragManager: { draggable: { type: 'link', linktext: 'Note#H1' } },
			fileManager: stubFileManager,
		}),
		{ type: 'link', linktext: 'Note#H1' },
	);
	assert.strictEqual(
		getObsidianDraggable({
			dragManager: { draggable: { type: 'file', file: { path: 123 } } },
			fileManager: stubFileManager,
		}),
		null,
	);
	assert.strictEqual(
		getObsidianDraggable({
			dragManager: { draggable: { type: 'unknown' } },
			fileManager: stubFileManager,
		}),
		null,
	);
});

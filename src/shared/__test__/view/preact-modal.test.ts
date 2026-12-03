import { PreactModal } from '../../view/preact-modal.ts';
import type { App } from 'obsidian';
import { type ComponentChild, createElement } from 'preact';
import { afterEach, assert, beforeEach, test, vi } from 'vitest';

const preactHarness = vi.hoisted(() => ({
	renderCalls: [] as Array<{ node: unknown; container: unknown }>,
}));

vi.mock('obsidian', () => ({
	Modal: class {
		app: unknown;
		contentEl = { tagName: 'DIV' };
		close = vi.fn();

		constructor(app: unknown) {
			this.app = app;
		}
	},
}));

vi.mock('preact', async () => {
	const actual = await vi.importActual<typeof import('preact')>('preact');
	return {
		...actual,
		render: (node: unknown, container: unknown) => {
			preactHarness.renderCalls.push({ node, container });
		},
	};
});

beforeEach(() => {
	preactHarness.renderCalls.length = 0;
});

afterEach(() => {
	vi.restoreAllMocks();
});

void test('PreactModal skips stale render if closed while async onOpen is pending', async () => {
	let resolveNode: (node: ComponentChild) => void = () => undefined;
	const modal = new PreactModal({} as App, () => {
		return new Promise<ComponentChild>((resolve) => {
			resolveNode = resolve;
		});
	});

	const opening = modal.onOpen();
	modal.onClose();
	assert.strictEqual(preactHarness.renderCalls.length, 1);
	assert.strictEqual(preactHarness.renderCalls[0]?.node, null);

	resolveNode(createElement('div', null, 'stale'));
	await opening;
	assert.strictEqual(preactHarness.renderCalls.length, 1);
});

void test('PreactModal prefers newer renderNode update pushed while async onOpen is awaiting', async () => {
	let resolveNode: (node: ComponentChild) => void = () => undefined;
	const modal = new PreactModal({} as App, () => {
		return new Promise<ComponentChild>((resolve) => {
			resolveNode = resolve;
		});
	});

	const opening = modal.onOpen();
	const newerNode = createElement('div', null, 'fresh');
	modal.renderNode(newerNode);
	const staleNode = createElement('div', null, 'stale');
	resolveNode(staleNode);
	await opening;

	const lastCall = preactHarness.renderCalls[preactHarness.renderCalls.length - 1];
	assert.strictEqual(lastCall?.node, newerNode);
});

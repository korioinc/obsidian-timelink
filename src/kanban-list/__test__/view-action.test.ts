import { runActionWithErrorNotice } from '../../shared/view/workspace-navigation.ts';
import { afterEach, assert, beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

void test.each([
	['Failed to open kanban board', 'Failed to open kanban board.'],
	['Failed to refresh kanban boards', 'Failed to refresh kanban boards.'],
])('failed list action is reported and absorbed: %s', async (label, message) => {
	const notices: string[] = [];

	await expect(
		runActionWithErrorNotice(label, message, () => Promise.reject(new Error('failed')), {
			notify: (text: string) => notices.push(text),
		}),
	).resolves.toBeUndefined();

	assert.deepEqual(notices, [message]);
	assert.strictEqual(vi.mocked(console).error.mock.calls.length, 1);
});

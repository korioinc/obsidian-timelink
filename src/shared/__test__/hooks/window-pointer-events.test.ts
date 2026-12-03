import {
	createPointerGestureSession,
	registerWindowPointerMoveAndUp,
} from '../../hooks/window-pointer-events.ts';
import { afterEach, assert, test, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
});

void test('pointercancel invokes onCancel once, skips pointerup commit, and removes every window listener', () => {
	const listeners = new Map<string, Set<(event: PointerEvent) => void>>();
	vi.stubGlobal('window', {
		addEventListener: (type: string, listener: (event: PointerEvent) => void) => {
			const registered = listeners.get(type) ?? new Set();
			registered.add(listener);
			listeners.set(type, registered);
		},
		removeEventListener: (type: string, listener: (event: PointerEvent) => void) => {
			listeners.get(type)?.delete(listener);
		},
	});
	const handleMove = vi.fn();
	const handleUp = vi.fn();
	const handleCancel = vi.fn();
	const unregister = registerWindowPointerMoveAndUp(handleMove, handleUp, {
		onCancel: handleCancel,
	});
	const event = { pointerId: 1 } as PointerEvent;

	listeners.get('pointercancel')?.forEach((listener) => listener(event));
	listeners.get('pointerup')?.forEach((listener) => listener(event));

	assert.strictEqual(handleCancel.mock.calls.length, 1);
	assert.strictEqual(handleUp.mock.calls.length, 0);
	unregister();
	assert.strictEqual(listeners.get('pointermove')?.size, 0);
	assert.strictEqual(listeners.get('pointerup')?.size, 0);
	assert.strictEqual(listeners.get('pointercancel')?.size, 0);
	assert.strictEqual(listeners.get('blur')?.size, 0);
});

void test('createPointerGestureSession ignores non-matching pointerId events', () => {
	const listeners = new Map<string, Set<(event: PointerEvent) => void>>();
	const targetWindow = {
		addEventListener: (type: string, listener: (event: PointerEvent) => void) => {
			const registered = listeners.get(type) ?? new Set();
			registered.add(listener);
			listeners.set(type, registered);
		},
		removeEventListener: (type: string, listener: (event: PointerEvent) => void) => {
			listeners.get(type)?.delete(listener);
		},
	} as unknown as Window;

	const moves: number[] = [];
	const ends: number[] = [];
	const cancel = vi.fn();
	const release = vi.fn();

	const dispose = createPointerGestureSession({
		target: {
			hasPointerCapture: () => true,
			setPointerCapture: () => undefined,
			releasePointerCapture: release,
		} as unknown as HTMLElement,
		pointerId: 7,
		targetWindow,
		onMove: (event) => moves.push(event.pointerId),
		onEnd: (event) => ends.push(event.pointerId),
		onCancel: cancel,
	});

	listeners.get('pointermove')?.forEach((listener) => listener({ pointerId: 9 } as PointerEvent));
	listeners.get('pointercancel')?.forEach((listener) => listener({ pointerId: 9 } as PointerEvent));
	listeners.get('pointerup')?.forEach((listener) => listener({ pointerId: 9 } as PointerEvent));

	assert.deepEqual(moves, []);
	assert.deepEqual(ends, []);
	assert.strictEqual(cancel.mock.calls.length, 0);

	listeners.get('pointermove')?.forEach((listener) => listener({ pointerId: 7 } as PointerEvent));
	listeners.get('pointerup')?.forEach((listener) => listener({ pointerId: 7 } as PointerEvent));

	assert.deepEqual(moves, [7]);
	assert.deepEqual(ends, [7]);
	assert.strictEqual(release.mock.calls.length, 1);

	dispose();
});

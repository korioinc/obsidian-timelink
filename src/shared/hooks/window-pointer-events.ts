type PointerMoveHandler = (event: PointerEvent) => void;
type PointerUpHandler = ((event: PointerEvent) => void) | (() => void);

type WindowPointerOptions = {
	pointerId?: number;
	onCancel?: () => void;
	targetWindow?: Window | null;
};

/** Attaches window-level move/commit/cancel listeners scoped to the active pointer gesture. */
export const registerWindowPointerMoveAndUp = (
	handlePointerMove: PointerMoveHandler,
	handlePointerUp: PointerUpHandler,
	options?: WindowPointerOptions,
): (() => void) => {
	const targetWindow = options?.targetWindow ?? window;
	const activePointerId = options?.pointerId;
	let finalized = false;

	const matchesPointer = (event: PointerEvent): boolean =>
		activePointerId === undefined ||
		event.pointerId === undefined ||
		event.pointerId === activePointerId;

	const cleanup = () => {
		targetWindow.removeEventListener('pointermove', onMove);
		targetWindow.removeEventListener('pointerup', onCommit);
		targetWindow.removeEventListener('pointercancel', onCancel);
		targetWindow.removeEventListener('blur', onBlur);
	};

	const onMove = (event: PointerEvent) => {
		if (finalized || !matchesPointer(event)) return;
		handlePointerMove(event);
	};

	const onCommit = (event: PointerEvent) => {
		if (finalized || !matchesPointer(event)) return;
		finalized = true;
		cleanup();
		handlePointerUp(event);
	};

	const cancel = () => {
		if (finalized) return;
		finalized = true;
		cleanup();
		options?.onCancel?.();
	};

	const onCancel = (event: PointerEvent) => {
		if (!matchesPointer(event)) return;
		cancel();
	};

	const onBlur = () => {
		cancel();
	};

	targetWindow.addEventListener('pointermove', onMove);
	targetWindow.addEventListener('pointerup', onCommit);
	targetWindow.addEventListener('pointercancel', onCancel);
	targetWindow.addEventListener('blur', onBlur, { once: true });
	return cleanup;
};

type PointerGestureSessionParams = {
	target?: HTMLElement | null;
	pointerId: number;
	targetWindow?: Window | null;
	onMove: PointerMoveHandler;
	onEnd: PointerUpHandler;
	onCancel: () => void;
};

/** Captures pointer ownership (best-effort) and coordinates window gesture cleanup. */
export const createPointerGestureSession = ({
	target,
	pointerId,
	targetWindow,
	onMove,
	onEnd,
	onCancel,
}: PointerGestureSessionParams): (() => void) => {
	let captured = false;
	if (target) {
		try {
			target.setPointerCapture?.(pointerId);
			captured = true;
		} catch {
			captured = false;
		}
	}

	const releaseCapture = () => {
		if (!captured || !target) return;
		captured = false;
		try {
			if (target.hasPointerCapture?.(pointerId)) {
				target.releasePointerCapture(pointerId);
			}
		} catch {
			// Ignore if pointer capture is already released or target detached.
		}
	};

	const unregisterListeners = registerWindowPointerMoveAndUp(
		onMove,
		(event) => {
			releaseCapture();
			onEnd(event);
		},
		{
			pointerId,
			onCancel: () => {
				releaseCapture();
				onCancel();
			},
			targetWindow: targetWindow ?? target?.ownerDocument?.defaultView ?? window,
		},
	);

	return () => {
		unregisterListeners();
		releaseCapture();
	};
};

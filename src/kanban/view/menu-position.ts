import { type Menu } from 'obsidian';

type AnchorElement = {
	ownerDocument: Document | null;
	getBoundingClientRect: () => Pick<DOMRect, 'left' | 'bottom'>;
};

function isAnchorElement(value: unknown): value is AnchorElement {
	if (!value || typeof value !== 'object') return false;
	const candidate = value as Partial<AnchorElement>;
	if (typeof candidate.getBoundingClientRect !== 'function' || !candidate.ownerDocument) {
		return false;
	}
	const HtmlElementConstructor = candidate.ownerDocument.defaultView?.HTMLElement;
	if (typeof HtmlElementConstructor === 'function') {
		return value instanceof HtmlElementConstructor;
	}
	return true;
}

function isKeyboardEvent(event: MouseEvent | KeyboardEvent, doc: Document | null): boolean {
	const KeyboardEventConstructor = doc?.defaultView?.KeyboardEvent;
	if (typeof KeyboardEventConstructor === 'function' && event instanceof KeyboardEventConstructor) {
		return true;
	}
	return typeof (event as Partial<KeyboardEvent>).key === 'string';
}

/**
 * Opens an Obsidian menu at non-zero pointer coordinates or anchored below the trigger element
 * using its owner document so Obsidian popout windows are handled safely.
 */
export function showMenuAtEventOrAnchor(
	menu: Menu,
	event: MouseEvent | KeyboardEvent,
	anchorEl?: HTMLElement | null,
): void {
	const resolvedAnchor =
		(isAnchorElement(anchorEl) ? anchorEl : null) ??
		(isAnchorElement(event.currentTarget) ? event.currentTarget : null) ??
		(isAnchorElement(event.target) ? event.target : null);
	const doc = resolvedAnchor?.ownerDocument ?? null;
	const clientX = (event as Partial<MouseEvent>).clientX;
	const clientY = (event as Partial<MouseEvent>).clientY;
	const hasNonZeroPointerCoords =
		typeof clientX === 'number' && typeof clientY === 'number' && (clientX !== 0 || clientY !== 0);
	const MouseEventConstructor = doc?.defaultView?.MouseEvent;
	const isMouseEvent =
		typeof MouseEventConstructor === 'function' ? event instanceof MouseEventConstructor : true;

	if (hasNonZeroPointerCoords && isMouseEvent && !isKeyboardEvent(event, doc)) {
		menu.showAtMouseEvent(event as MouseEvent);
		return;
	}

	if (resolvedAnchor && doc) {
		const anchorRect = resolvedAnchor.getBoundingClientRect();
		menu.showAtPosition({ x: anchorRect.left, y: anchorRect.bottom }, doc);
		return;
	}

	if (!isKeyboardEvent(event, doc)) {
		menu.showAtMouseEvent(event as MouseEvent);
	}
}

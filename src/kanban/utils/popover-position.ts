export function resolveAddLanePopoverStyle(
	anchorRect: Pick<DOMRect, 'bottom' | 'right'> | null,
	viewportWidth: number,
	margin = 12,
): Record<string, string> {
	const top = anchorRect ? Math.max(margin, Math.round(anchorRect.bottom + 8)) : 16;
	if (viewportWidth > 0 && viewportWidth < 480) {
		return {
			top: `${top}px`,
			left: `${margin}px`,
			right: `${margin}px`,
		};
	}

	const rawRight =
		anchorRect && viewportWidth > 0 ? Math.round(viewportWidth - anchorRect.right) : 24;
	const maxRight = viewportWidth > 0 ? Math.max(margin, viewportWidth - 320 - margin) : rawRight;
	const right = Math.max(margin, Math.min(rawRight, maxRight));
	return {
		top: `${top}px`,
		right: `${right}px`,
		maxWidth: `calc(100vw - ${right + margin}px)`,
	};
}

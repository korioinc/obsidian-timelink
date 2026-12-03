import {
	DEFAULT_EVENT_COLOR,
	compareDateKey,
	normalizeEventColor,
} from '../../../shared/event/model-utils';
import type { SelectionSpan } from '../../utils/week-event-layout';

type DragOverlayProps = {
	weekIndex: number;
	columnCount?: number;
	dragRange: { start: string; end: string } | null;
	resizeRange: { start: string; end: string } | null;
	dragHoverIndex: number | null;
	indexByDateKey: Map<string, number>;
	gridByIndex: Array<{ key: string }>;
	draggingColor?: string;
	resizingColor?: string;
	selectionSpan?: SelectionSpan | null;
};

export const DragOverlay = ({
	weekIndex,
	columnCount = 7,
	dragRange,
	resizeRange,
	dragHoverIndex,
	indexByDateKey,
	gridByIndex,
	draggingColor,
	resizingColor,
	selectionSpan,
}: DragOverlayProps) => {
	const gridTemplateStyle = {
		gridTemplateColumns: `repeat(${Math.max(1, columnCount)}, minmax(0, 1fr))`,
	};
	const weekStartIndex = weekIndex * columnCount;
	const weekEndIndex = weekStartIndex + columnCount - 1;

	const renderRangeOverlay = () => {
		if (!dragRange && !resizeRange) return null;
		const range = resizeRange ?? dragRange;
		if (!range) return null;
		let startIndex = indexByDateKey.get(range.start);
		let endIndex = indexByDateKey.get(range.end);
		const gridStartKey = gridByIndex[0]?.key;
		const gridEndKey = gridByIndex[gridByIndex.length - 1]?.key;
		if (startIndex === undefined) {
			if (gridStartKey && compareDateKey(range.start, gridStartKey) < 0) {
				startIndex = 0;
			} else {
				return null;
			}
		}
		if (endIndex === undefined) {
			if (gridEndKey && compareDateKey(range.end, gridEndKey) > 0) {
				endIndex = gridByIndex.length - 1;
			} else {
				return null;
			}
		}
		if (endIndex < weekStartIndex || startIndex > weekEndIndex) return null;
		const clampedStart = Math.max(startIndex, weekStartIndex);
		const clampedEnd = Math.min(endIndex, weekEndIndex);
		const columnStart = clampedStart - weekStartIndex + 1;
		const span = clampedEnd - clampedStart + 1;
		const overlayColor =
			normalizeEventColor(resizeRange ? resizingColor : draggingColor) ?? DEFAULT_EVENT_COLOR;
		return (
			<div className="pointer-events-none absolute inset-0 z-5 grid" style={gridTemplateStyle}>
				<div
					className="h-full w-full"
					style={{
						gridColumn: `${columnStart} / span ${span}`,
						backgroundColor: `color-mix(in srgb, ${overlayColor} 24%, transparent)`,
					}}
				/>
			</div>
		);
	};

	const renderHoverOverlay = () => {
		if (dragHoverIndex === null) return null;
		if (dragHoverIndex < weekStartIndex || dragHoverIndex > weekEndIndex) return null;
		const columnStart = dragHoverIndex - weekStartIndex + 1;
		const overlayColor = normalizeEventColor(draggingColor) ?? DEFAULT_EVENT_COLOR;
		return (
			<div className="pointer-events-none absolute inset-0 z-5 grid" style={gridTemplateStyle}>
				<div
					className="h-full w-full"
					style={{
						gridColumn: `${columnStart} / span 1`,
						backgroundColor: `color-mix(in srgb, ${overlayColor} 24%, transparent)`,
					}}
				/>
			</div>
		);
	};

	return (
		<>
			{renderRangeOverlay()}
			{renderHoverOverlay()}
			{selectionSpan ? (
				<div className="pointer-events-none absolute inset-0 z-0 grid" style={gridTemplateStyle}>
					<div
						className="h-full w-full border"
						style={{
							gridColumn: `${selectionSpan.columnStart} / span ${selectionSpan.span}`,
							borderColor: `color-mix(in srgb, ${DEFAULT_EVENT_COLOR} 38%, transparent)`,
							backgroundColor: `color-mix(in srgb, ${DEFAULT_EVENT_COLOR} 10%, transparent)`,
						}}
					/>
				</div>
			) : null}
		</>
	);
};

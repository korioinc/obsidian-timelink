import { canMoveEvent } from '../../../shared/event/event-sync';
import { DEFAULT_EVENT_COLOR, normalizeEventColor } from '../../../shared/event/model-utils';
import type { EventLocation } from '../../../shared/event/types';
import type { EventSegment } from '../../types';
import { AllDayEventContent } from '../common/AllDayEventContent';
import { useCallback, useEffect, useState } from 'preact/hooks';

type MorePopoverProps = {
	moreMenu: { dateKey: string } | null;
	moreMenuEvents: Array<{ segment: EventSegment; location: EventLocation }>;
	dayGridRef: { current: HTMLDivElement | null };
	onClose: () => void;
	onEventClick: (segment: EventSegment) => void;
	onDragStartFromPopover: (event: DragEvent, segment: EventSegment, sourceDateKey: string) => void;
	onDragEnd: () => void;
	onToggleCompleted: (segment: EventSegment) => void;
};

type PopoverGeometry = {
	left: number;
	top: number;
	width: number;
	maxHeight: number;
};

const POPOVER_MARGIN = 8;

const computePopoverGeometry = (
	gridEl: HTMLDivElement,
	dateKey: string,
	eventCount: number,
): PopoverGeometry | null => {
	const cell = gridEl.querySelector<HTMLElement>(`[data-date-key="${dateKey}"]`);
	if (!cell) return null;
	const cellRect = cell.getBoundingClientRect();
	const gridRect = gridEl.getBoundingClientRect();
	if (gridRect.width <= 0 || gridRect.height <= 0) return null;

	const maxAllowedWidth = Math.max(160, gridRect.width - POPOVER_MARGIN * 2);
	const width = Math.min(Math.max(cellRect.width * 1.4, 200), maxAllowedWidth);
	const rawLeft = cellRect.left - gridRect.left;
	const left = Math.max(POPOVER_MARGIN, Math.min(rawLeft, gridRect.width - width - POPOVER_MARGIN));

	const scrollRect = gridEl.parentElement?.getBoundingClientRect();
	const visibleTop =
		scrollRect && scrollRect.height > 0 ? Math.max(0, scrollRect.top - gridRect.top) : 0;
	const visibleBottom =
		scrollRect && scrollRect.height > 0
			? Math.min(gridRect.height, scrollRect.bottom - gridRect.top)
			: gridRect.height;
	const visibleHeight = Math.max(0, visibleBottom - visibleTop);

	const maxAllowedHeight = Math.max(140, visibleHeight - POPOVER_MARGIN * 2);
	const estimatedHeight = Math.min(maxAllowedHeight, 72 + eventCount * 22);
	const rawTop = cellRect.top - gridRect.top;
	const minTop = visibleTop + POPOVER_MARGIN;
	const maxTop = Math.max(minTop, visibleBottom - estimatedHeight - POPOVER_MARGIN);
	const top = Math.max(minTop, Math.min(rawTop, maxTop));
	const maxHeight = Math.max(120, visibleBottom - top - POPOVER_MARGIN);

	return { left, top, width, maxHeight };
};

export const MorePopover = ({
	moreMenu,
	moreMenuEvents,
	dayGridRef,
	onClose,
	onEventClick,
	onDragStartFromPopover,
	onDragEnd,
	onToggleCompleted,
}: MorePopoverProps) => {
	const [geometry, setGeometry] = useState<PopoverGeometry | null>(null);
	const dateKey = moreMenu?.dateKey ?? null;

	const updateGeometry = useCallback(() => {
		const gridEl = dayGridRef.current;
		if (!gridEl || !dateKey) {
			setGeometry(null);
			return;
		}
		setGeometry(computePopoverGeometry(gridEl, dateKey, moreMenuEvents.length));
	}, [dateKey, dayGridRef, moreMenuEvents.length]);

	useEffect(() => {
		updateGeometry();
		const gridEl = dayGridRef.current;
		if (!gridEl || !dateKey) return;
		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(updateGeometry);
		observer.observe(gridEl);
		return () => observer.disconnect();
	}, [dateKey, dayGridRef, updateGeometry]);

	useEffect(() => {
		if (!dateKey) return;
		const targetWindow = dayGridRef.current?.ownerDocument?.defaultView ?? window;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			onClose();
		};
		targetWindow.addEventListener('keydown', handleKeyDown);
		return () => targetWindow.removeEventListener('keydown', handleKeyDown);
	}, [dateKey, dayGridRef, onClose]);

	if (!moreMenu || !geometry) return null;

	return (
		<div className="pointer-events-none absolute inset-0 z-[60]">
			<div
				className="pointer-events-auto absolute inset-0"
				onPointerDown={(event) => {
					event.stopPropagation();
				}}
				onClick={(event) => {
					event.stopPropagation();
					onClose();
				}}
			/>
			<div
				className="pointer-events-auto absolute flex flex-col rounded-lg border border-[var(--background-modifier-border)] bg-[var(--background-primary)] p-4 text-[color:var(--text-normal)] shadow-xl"
				style={{
					width: `${geometry.width}px`,
					left: `${geometry.left}px`,
					top: `${geometry.top}px`,
					maxHeight: `${geometry.maxHeight}px`,
				}}
				onPointerDown={(event) => event.stopPropagation()}
				onClick={(event) => event.stopPropagation()}
			>
				<div className="mb-2 flex shrink-0 items-center justify-between">
					<div className="text-sm font-semibold">{moreMenu.dateKey}</div>
					<button
						type="button"
						aria-label="Close"
						className="timelink-icon-btn inline-flex shrink-0 cursor-pointer items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]"
						onClick={onClose}
					>
						×
					</button>
				</div>
				<div className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto">
					{moreMenuEvents.map(({ segment, location }, index) => {
						const eventColor = normalizeEventColor(segment.event.color) ?? DEFAULT_EVENT_COLOR;
						const popoverSegment = { ...segment, location };
						return (
							<div
								key={`${segment.event.id ?? segment.event.title}-${index}`}
								className={`group relative h-[20px] shrink-0 cursor-pointer truncate rounded-md px-2 py-0.5 text-[11px] leading-tight font-semibold text-[color:var(--text-on-accent)] ${
									segment.event.completed ? 'opacity-60' : ''
								}`}
								draggable={canMoveEvent(segment.event)}
								style={{
									backgroundColor: eventColor,
									border: `1px solid ${eventColor}`,
								}}
								onPointerDown={(event) => {
									event.stopPropagation();
								}}
								onDragStart={(event) => {
									event.stopPropagation();
									onDragStartFromPopover(event, popoverSegment, moreMenu.dateKey);
								}}
								onDragEnd={(event) => {
									event.stopPropagation();
									onDragEnd();
								}}
								onClick={(event) => {
									event.stopPropagation();
									onEventClick(popoverSegment);
								}}
							>
								<AllDayEventContent
									segment={popoverSegment}
									onToggleCompleted={onToggleCompleted}
									containerClassName="inline-flex items-center gap-1"
								/>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
};

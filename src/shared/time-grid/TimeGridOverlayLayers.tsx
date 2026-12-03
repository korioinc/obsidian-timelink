import { DEFAULT_EVENT_COLOR } from '../event/model-utils';
import type { TimeGridOverlaySegment } from './overlay-model';

type TimeGridRangeOverlayProps = {
	segments: TimeGridOverlaySegment[];
	columnCount: number;
	slotMinutes: number;
	slotHeight: number;
	borderColor: string;
	backgroundColor: string;
	keyPrefix: string;
};

const TimeGridRangeOverlay = ({
	segments,
	columnCount,
	slotMinutes,
	slotHeight,
	borderColor,
	backgroundColor,
	keyPrefix,
}: TimeGridRangeOverlayProps) => {
	if (segments.length === 0) return null;
	const columnWidth = 100 / Math.max(1, columnCount);
	return (
		<div className="pointer-events-none absolute inset-0 z-10">
			{segments.map((segment) => {
				const heightMinutes = Math.max(0, segment.endMinutes - segment.startMinutes);
				return (
					<div
						key={`${keyPrefix}-${segment.columnIndex}`}
						className="absolute rounded-sm border"
						style={{
							top: `${(segment.startMinutes / slotMinutes) * slotHeight}px`,
							height: `${(heightMinutes / slotMinutes) * slotHeight}px`,
							left: `calc(${columnWidth * segment.columnIndex}% + 2px)`,
							width: `calc(${columnWidth}% - 4px)`,
							borderColor,
							backgroundColor,
						}}
					/>
				);
			})}
		</div>
	);
};

type TimeGridOverlayLayersProps = {
	selectionSegments: TimeGridOverlaySegment[];
	timedDragSegments: TimeGridOverlaySegment[];
	columnCount: number;
	slotMinutes: number;
	slotHeight: number;
	dragColor: string;
	showNowIndicator: boolean;
	nowTop: number;
	nowIndicatorLeft: string;
	nowIndicatorWidth: string;
};

export const TimeGridOverlayLayers = ({
	selectionSegments,
	timedDragSegments,
	columnCount,
	slotMinutes,
	slotHeight,
	dragColor,
	showNowIndicator,
	nowTop,
	nowIndicatorLeft,
	nowIndicatorWidth,
}: TimeGridOverlayLayersProps) => (
	<>
		<TimeGridRangeOverlay
			segments={selectionSegments}
			columnCount={columnCount}
			slotMinutes={slotMinutes}
			slotHeight={slotHeight}
			borderColor={`color-mix(in srgb, ${DEFAULT_EVENT_COLOR} 38%, transparent)`}
			backgroundColor={`color-mix(in srgb, ${DEFAULT_EVENT_COLOR} 10%, transparent)`}
			keyPrefix="selection"
		/>
		<TimeGridRangeOverlay
			segments={timedDragSegments}
			columnCount={columnCount}
			slotMinutes={slotMinutes}
			slotHeight={slotHeight}
			borderColor={`color-mix(in srgb, ${dragColor} 38%, transparent)`}
			backgroundColor={`color-mix(in srgb, ${dragColor} 10%, transparent)`}
			keyPrefix="drag"
		/>
		{showNowIndicator ? (
			<div className="pointer-events-none absolute inset-0 z-50">
				<div
					className="absolute h-[2px] bg-[var(--text-error)]"
					style={{
						top: `${nowTop}px`,
						left: nowIndicatorLeft,
						width: nowIndicatorWidth,
					}}
				/>
			</div>
		) : null}
	</>
);

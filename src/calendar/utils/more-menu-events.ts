import type { EventSegment } from '../types';
import { compareEventStartTimeThenTitle } from './event-order';
import { getWeekEventLayout } from './week-event-layout';

type MoreMenuState = { dateKey: string } | null;

type MoreMenuPlacementLike = {
	weekRow: number;
	columnStart: number;
	spanInWeek: number;
	segment: {
		event: {
			startTime?: string;
			title?: string;
		};
	};
};

export const orderMoreMenuPlacements = <T extends MoreMenuPlacementLike>(placements: T[]): T[] => {
	return [...placements].sort((a, b) => {
		if (a.weekRow !== b.weekRow) return a.weekRow - b.weekRow;
		if (a.columnStart !== b.columnStart) return a.columnStart - b.columnStart;
		if (a.spanInWeek !== b.spanInWeek) return b.spanInWeek - a.spanInWeek;
		return compareEventStartTimeThenTitle(
			a.segment.event.startTime,
			b.segment.event.startTime,
			a.segment.event.title,
			b.segment.event.title,
		);
	});
};

type BuildMoreMenuEventsParams = {
	eventSegments: EventSegment[];
	indexByDateKey: Map<string, number>;
	moreMenu: MoreMenuState;
};

export const buildMoreMenuEvents = ({
	eventSegments,
	indexByDateKey,
	moreMenu,
}: BuildMoreMenuEventsParams): Array<{
	segment: EventSegment;
	location: EventSegment['location'];
}> => {
	if (!moreMenu) return [];
	const index = indexByDateKey.get(moreMenu.dateKey);
	if (index === undefined) return [];
	const weekStartIndex = Math.floor(index / 7) * 7;
	const weekEndIndex = weekStartIndex + 6;
	const layout = getWeekEventLayout(
		eventSegments,
		weekStartIndex,
		weekEndIndex,
		Number.MAX_SAFE_INTEGER,
	);
	const dayOffset = index - weekStartIndex;
	const isInDay = (placement: { columnStart: number; spanInWeek: number }) => {
		const startOffset = Math.max(0, placement.columnStart - 1);
		const endOffset = Math.min(6, startOffset + placement.spanInWeek - 1);
		return dayOffset >= startOffset && dayOffset <= endOffset;
	};
	const orderedPlacements = orderMoreMenuPlacements(
		[...layout.multiDayPlacements, ...layout.singleDayPlacements].filter(isInDay),
	);
	return orderedPlacements.map((placement) => ({
		segment: placement.segment,
		location: placement.segment.location,
	}));
};

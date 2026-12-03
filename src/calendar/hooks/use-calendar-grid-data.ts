import { formatDateKey } from '../../shared/event/model-utils';
import { getDateKeyFromPointer as getDateKeyFromPointerInGrid } from '../../shared/time-grid/pointer-geometry';
import { deriveGridByIndex, deriveIndexByDateKey } from '../services/interaction/derivers';
import { buildMonthGrid, buildWeekGrid, type DayCellData } from '../utils/date-grid';
import { getMonthGridDateKeyFromPoint } from '../utils/month-calendar-utils';
import { useCallback, useMemo, useRef } from 'preact/hooks';

export const buildDayGrid = (currentDate: Date): DayCellData[] => [
	{
		date: new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()),
		inMonth: true,
	},
];

export const deriveDateKeysFromGrid = (grid: DayCellData[]): string[] =>
	grid.map((cell) => formatDateKey(cell.date));

type UseCalendarGridDataParams = {
	currentDate: Date;
	view: 'month' | 'week' | 'day';
	weekStartsOn?: number;
};

export const useCalendarGridData = ({
	currentDate,
	view,
	weekStartsOn = 0,
}: UseCalendarGridDataParams) => {
	const grid = useMemo(() => {
		if (view === 'day') return buildDayGrid(currentDate);
		if (view === 'week') return buildWeekGrid(currentDate, weekStartsOn);
		return buildMonthGrid(currentDate.getFullYear(), currentDate.getMonth() + 1, weekStartsOn);
	}, [currentDate, view, weekStartsOn]);
	const gridByIndex = useMemo(() => deriveGridByIndex(grid), [grid]);
	const indexByDateKey = useMemo(() => deriveIndexByDateKey(gridByIndex), [gridByIndex]);
	const dateKeys = useMemo(() => deriveDateKeysFromGrid(grid), [grid]);
	const gridRef = useRef<HTMLDivElement | null>(null);
	const getDateKeyFromPointer = useCallback(
		(clientX: number, clientY: number) => {
			if (view === 'day') {
				return dateKeys[0] ?? null;
			}
			const gridEl = gridRef.current;
			if (!gridEl) return null;
			const rect = gridEl.getBoundingClientRect();
			if (view === 'month') {
				return getMonthGridDateKeyFromPoint(
					clientX,
					clientY,
					{ left: rect.left, top: rect.top, width: rect.width, height: rect.height },
					gridByIndex,
				);
			}
			return getDateKeyFromPointerInGrid(clientX, rect, dateKeys);
		},
		[dateKeys, gridByIndex, view],
	);

	return {
		grid,
		gridByIndex,
		indexByDateKey,
		dateKeys,
		gridRef,
		getDateKeyFromPointer,
	};
};

import { useTimeGridSelection } from '../../shared/hooks/use-time-grid-selection';
import { SLOT_MINUTES } from '../constants';
import { deriveSelectionRange } from '../services/interaction/derivers';
import {
	createSelectionHandlers,
	createSelectionPointerUpHandler,
	EMPTY_SELECTION,
	isSelectionActive,
} from '../services/interaction/selection';
import type { CreateEventState } from '../types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

type UseDateSelectionParams = {
	indexByDateKey: Map<string, number>;
	setCreateModal: (next: CreateEventState) => void;
	isSelectionBlocked: boolean;
	gridRef?: { current: HTMLDivElement | null };
};

export const useDateSelection = ({
	indexByDateKey,
	setCreateModal,
	isSelectionBlocked,
	gridRef,
}: UseDateSelectionParams) => {
	const [selection, setSelection] = useState(() => EMPTY_SELECTION);
	const selectionRef = useRef(selection);
	selectionRef.current = selection;
	const {
		beginSelection: rawBeginSelection,
		updateSelection,
		endSelection,
	} = useMemo(() => createSelectionHandlers(setSelection), []);
	const isSelecting = useMemo(() => isSelectionActive(selection), [selection]);

	const beginSelection = useCallback(
		(dateKey: string, event?: PointerEvent) => {
			if (isSelectionBlocked) return;
			if (
				event &&
				(event.pointerType === 'touch' || event.isPrimary === false || event.button !== 0)
			) {
				return;
			}
			rawBeginSelection(dateKey);
		},
		[isSelectionBlocked, rawBeginSelection],
	);

	useEffect(() => {
		if (!isSelecting) return;
		const targetWindow = gridRef?.current?.ownerDocument?.defaultView ?? window;
		const handlePointerUp = createSelectionPointerUpHandler(
			() => selectionRef.current,
			setCreateModal,
			endSelection,
		);
		const handleCancel = () => {
			endSelection();
		};
		targetWindow.addEventListener('pointerup', handlePointerUp);
		targetWindow.addEventListener('pointercancel', handleCancel);
		targetWindow.addEventListener('blur', handleCancel);
		return () => {
			targetWindow.removeEventListener('pointerup', handlePointerUp);
			targetWindow.removeEventListener('pointercancel', handleCancel);
			targetWindow.removeEventListener('blur', handleCancel);
		};
	}, [endSelection, gridRef, isSelecting, setCreateModal]);

	const selectionRange = useMemo(
		() => deriveSelectionRange(selection, indexByDateKey),
		[selection, indexByDateKey],
	);

	return {
		selection,
		selectionRange,
		beginSelection,
		updateSelection,
		endSelection,
	};
};

type UseCalendarSelectionsParams = UseDateSelectionParams & {
	dateKeys: string[];
	slotHeight: number;
};

export const useCalendarSelections = ({
	indexByDateKey,
	dateKeys,
	slotHeight,
	setCreateModal,
	isSelectionBlocked,
	gridRef,
}: UseCalendarSelectionsParams) => {
	const dateSelection = useDateSelection({
		indexByDateKey,
		setCreateModal,
		isSelectionBlocked,
		gridRef,
	});

	const {
		timeSelection,
		timeSelectionRange,
		endSelection: endTimeSelection,
		handleTimeGridPointerDown,
	} = useTimeGridSelection({
		dateKeys,
		slotHeight,
		stepMinutes: SLOT_MINUTES,
		defaultTaskEvent: false,
		isSelectionBlocked,
		setCreateModal,
	});

	const endSelection = useCallback(() => {
		dateSelection.endSelection();
		endTimeSelection();
	}, [dateSelection.endSelection, endTimeSelection]);

	return {
		...dateSelection,
		endSelection,
		timeSelection,
		timeSelectionRange,
		handleTimeGridPointerDown,
	};
};

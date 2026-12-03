import { useEffect, useRef, useState } from 'preact/hooks';

const toValidDate = (date?: Date): Date | null => {
	if (!date) return null;
	return Number.isNaN(date.getTime()) ? null : date;
};

export const useSyncedCurrentDate = (initialDate?: Date) => {
	const [currentDate, setCurrentDate] = useState(() => toValidDate(initialDate) ?? new Date());
	const initialDateKeyRef = useRef(toValidDate(initialDate)?.getTime() ?? null);

	useEffect(() => {
		const validInitial = toValidDate(initialDate);
		const nextKey = validInitial?.getTime() ?? null;
		if (nextKey === initialDateKeyRef.current) return;
		initialDateKeyRef.current = nextKey;
		if (!validInitial) return;
		setCurrentDate(validInitial);
	}, [initialDate]);

	return { currentDate };
};

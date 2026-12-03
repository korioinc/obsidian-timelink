import { useEffect, useState } from 'preact/hooks';

export const useMinuteTicker = (enabled = true) => {
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		if (!enabled) return;
		let timeoutId: number | null = null;
		let disposed = false;
		const doc = window.document;

		const scheduleNextTick = () => {
			if (disposed) return;
			const current = new Date();
			const msUntilNextMinute = (60 - current.getSeconds()) * 1000 - current.getMilliseconds() + 50;
			timeoutId = window.setTimeout(
				() => {
					if (disposed) return;
					setNow(new Date());
					scheduleNextTick();
				},
				Math.max(250, msUntilNextMinute),
			);
		};

		const refreshNow = () => {
			if (disposed) return;
			setNow(new Date());
		};

		const handleVisibilityChange = () => {
			if (doc.visibilityState === 'visible') {
				refreshNow();
			}
		};

		scheduleNextTick();
		window.addEventListener('focus', refreshNow);
		doc.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			disposed = true;
			if (timeoutId !== null) {
				window.clearTimeout(timeoutId);
			}
			window.removeEventListener('focus', refreshNow);
			doc.removeEventListener('visibilitychange', handleVisibilityChange);
		};
	}, [enabled]);

	return now;
};

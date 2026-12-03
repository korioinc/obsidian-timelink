type EventLoadErrorPanelProps = {
	message: string;
	onRetry?: () => void;
};

export const EventLoadErrorPanel = ({ message, onRetry }: EventLoadErrorPanelProps) => (
	<div className="mx-auto mt-16 max-w-md border border-dashed border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-6 text-center text-sm text-[color:var(--text-muted)]">
		<p>{message}</p>
		{onRetry ? (
			<button
				type="button"
				className="mt-4 cursor-pointer rounded border border-[var(--background-modifier-border)] bg-[var(--background-primary)] px-3 py-1.5 text-xs font-medium text-[color:var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
				onClick={onRetry}
			>
				Retry
			</button>
		) : null}
	</div>
);

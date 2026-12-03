import { CheckIcon, XIcon } from './icons';
import { h } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

type CardEditorInputProps = {
	value: string;
	onChange: (value: string) => void;
	onSubmit: (value: string) => void;
	onCancel: () => void;
	placeholder?: string;
	containerClassName?: string;
	inputClassName?: string;
	contentStyle?: Record<string, string>;
	actionContainerClassName?: string;
};

const ACTION_BUTTON_CLASS =
	'timelink-editor-action-btn inline-flex shrink-0 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]';
const ACTION_ICON_SIZE = 14;

const stopPointer = (event: Event) => {
	event.stopPropagation();
};

export function CardEditorInput({
	value,
	onChange,
	onSubmit,
	onCancel,
	placeholder,
	containerClassName,
	inputClassName,
	contentStyle,
	actionContainerClassName,
}: CardEditorInputProps): h.JSX.Element {
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const onChangeRef = useRef(onChange);
	const onSubmitRef = useRef(onSubmit);
	const onCancelRef = useRef(onCancel);

	useEffect(() => {
		onChangeRef.current = onChange;
	}, [onChange]);

	useEffect(() => {
		onSubmitRef.current = onSubmit;
	}, [onSubmit]);

	useEffect(() => {
		onCancelRef.current = onCancel;
	}, [onCancel]);

	const resizeToFit = () => {
		const input = inputRef.current;
		if (!input) return;
		input.setCssProps({ height: 'auto' });
		input.setCssProps({ height: `${input.scrollHeight}px` });
	};

	useLayoutEffect(() => {
		resizeToFit();
	}, [value, contentStyle]);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	const getCurrentValue = () => inputRef.current?.value ?? value ?? '';

	return (
		<div className={containerClassName} data-card-input="true" draggable={false}>
			<textarea
				ref={inputRef}
				className={inputClassName}
				style={{
					overflow: 'hidden',
					resize: 'none',
					display: 'block',
					boxSizing: 'border-box',
					...(contentStyle ?? {}),
				}}
				rows={1}
				placeholder={placeholder}
				value={value}
				draggable={false}
				onMouseDown={(event) => event.stopPropagation()}
				onPointerDown={(event) => event.stopPropagation()}
				onDragStart={(event) => {
					event.stopPropagation();
					event.preventDefault();
				}}
				onInput={(event) => {
					const nextValue = event.currentTarget.value;
					onChangeRef.current(nextValue);
					resizeToFit();
				}}
				onKeyDown={(event) => {
					if (event.isComposing) return;
					if (event.key === 'Enter' && !event.shiftKey) {
						event.preventDefault();
						onSubmitRef.current(getCurrentValue());
						return;
					}
					if (event.key === 'Escape') {
						event.preventDefault();
						onCancelRef.current();
					}
				}}
			/>
			<div
				className={actionContainerClassName ?? 'flex items-center gap-2'}
				data-card-input-actions="true"
				draggable={false}
			>
				<button
					type="button"
					className={`${ACTION_BUTTON_CLASS} timelink-editor-action-btn--primary`}
					aria-label="Save"
					draggable={false}
					onMouseDown={stopPointer}
					onPointerDown={stopPointer}
					onClick={() => onSubmit(getCurrentValue())}
				>
					<CheckIcon size={ACTION_ICON_SIZE} />
				</button>
				<button
					type="button"
					className={ACTION_BUTTON_CLASS}
					aria-label="Cancel"
					draggable={false}
					onMouseDown={stopPointer}
					onPointerDown={stopPointer}
					onClick={onCancel}
				>
					<XIcon size={ACTION_ICON_SIZE} />
				</button>
			</div>
		</div>
	);
}

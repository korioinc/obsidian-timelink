import { Modal, Setting, type App } from 'obsidian';

type ConfirmationModalOptions = {
	message: string;
	confirmLabel?: string;
	confirmClass?: string;
	toggleLabel?: string;
	signal?: AbortSignal;
};

type ConfirmationModalResult = {
	approved: boolean;
	toggleValue: boolean;
};

class ConfirmationModal extends Modal {
	private toggleValue = false;
	private resolved = false;

	constructor(
		app: App,
		private readonly options: ConfirmationModalOptions,
		private readonly onResolve: (result: ConfirmationModalResult) => void,
	) {
		super(app);
	}

	private resolveOnce(result: ConfirmationModalResult): void {
		if (this.resolved) return;
		this.resolved = true;
		this.onResolve(result);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('p', { text: this.options.message });

		if (this.options.toggleLabel) {
			new Setting(contentEl).setName(this.options.toggleLabel).addToggle((toggle) => {
				toggle.setValue(this.toggleValue);
				toggle.onChange((value) => {
					this.toggleValue = value;
				});
			});
		}

		const actions = contentEl.createDiv({ cls: 'timelink-button-group modal-button-container' });
		const cancelButton = actions.createEl('button', { text: 'Cancel' });
		cancelButton.addEventListener('click', () => {
			this.resolveOnce({ approved: false, toggleValue: false });
			this.close();
		});

		const confirmButton = actions.createEl('button', {
			text: this.options.confirmLabel ?? 'Confirm',
			cls: this.options.confirmClass ?? 'mod-cta',
		});
		confirmButton.addEventListener('click', () => {
			this.resolveOnce({
				approved: true,
				toggleValue: this.options.toggleLabel ? this.toggleValue : false,
			});
			this.close();
		});
	}

	onClose(): void {
		this.resolveOnce({ approved: false, toggleValue: false });
		this.contentEl.empty();
	}
}

export function requestConfirmationModal(
	app: App,
	options: ConfirmationModalOptions,
): Promise<ConfirmationModalResult> {
	return new Promise((resolve) => {
		const abortResult: ConfirmationModalResult = { approved: false, toggleValue: false };
		const signal = options.signal;
		let modal: ConfirmationModal | null = null;
		const handleAbort = () => modal?.close();
		const finish = (result: ConfirmationModalResult) => {
			signal?.removeEventListener('abort', handleAbort);
			resolve(result);
		};
		if (signal?.aborted) {
			finish(abortResult);
			return;
		}
		modal = new ConfirmationModal(app, options, finish);
		signal?.addEventListener('abort', handleAbort, { once: true });
		modal.open();
	});
}

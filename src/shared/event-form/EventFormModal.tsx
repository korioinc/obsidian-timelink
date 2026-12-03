import { PreactModal } from '../view/preact-modal';
import { EventFormView } from './EventFormView';
import type { EventFormDraft, EventFormProps } from './event-form-types';
import type { App } from 'obsidian';

export type { EventFormDraft, EventFormProps };

export class EventFormModal {
	private modal: PreactModal;
	private props: EventFormProps;
	private openState = false;

	constructor(app: App, props: EventFormProps) {
		this.props = props;
		this.modal = new PreactModal(app, () => this.renderForm(), {
			onClose: () => {
				if (!this.openState) return;
				this.openState = false;
				this.props.onClose();
			},
		});
		this.modal.containerEl.addClass('timelink-input-modal-container');
	}

	private renderForm() {
		const { headerTitle, noteAction } = this.props;
		this.modal.setTitle(headerTitle ?? '');
		return (
			<EventFormView
				{...this.props}
				noteAction={
					noteAction &&
					(() => {
						noteAction();
						this.close();
					})
				}
			/>
		);
	}

	isClosed(): boolean {
		return !this.openState;
	}

	updateProps(nextProps: EventFormProps) {
		this.props = nextProps;
		if (this.openState) this.modal.renderNode(this.renderForm());
	}

	open() {
		this.openState = true;
		this.modal.open();
	}

	close(options?: { silent?: boolean }) {
		if (options?.silent) this.openState = false;
		this.modal.close();
	}
}

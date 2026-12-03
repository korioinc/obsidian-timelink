import { Modal, App } from 'obsidian';
import type { ComponentChild } from 'preact';
import { render } from 'preact';

type RenderCallback = (close: () => void) => ComponentChild | Promise<ComponentChild>;

type PreactModalOptions = {
	onClose?: () => void;
};

/** Obsidian Modal wrapper that safely reconciles async open against imperative prop updates. */
export class PreactModal extends Modal {
	private onOpenCallback: RenderCallback;
	private onCloseCallback?: () => void;
	private contentElRef: HTMLElement | null = null;
	private renderRevision = 0;
	private pendingNode: ComponentChild | null = null;
	private hasPendingNode = false;

	constructor(app: App, onOpenCallback: RenderCallback, options?: PreactModalOptions) {
		super(app);
		this.onOpenCallback = onOpenCallback;
		this.onCloseCallback = options?.onClose;
	}

	async onOpen() {
		const { contentEl } = this;
		this.contentElRef = contentEl;
		const revisionAtOpen = this.renderRevision;
		try {
			const node = await this.onOpenCallback(() => this.close());
			if (this.contentElRef !== contentEl) return;
			// Prefer newer props pushed while super.onOpen / callback was still awaiting.
			const nodeToRender =
				this.renderRevision !== revisionAtOpen && this.hasPendingNode ? this.pendingNode : node;
			this.hasPendingNode = false;
			this.pendingNode = null;
			render(nodeToRender, contentEl);
		} catch (error) {
			console.error('Failed to open modal', error);
			if (this.contentElRef === contentEl) {
				this.close();
			}
		}
	}

	onClose() {
		const { contentEl } = this;
		render(null, contentEl);
		this.contentElRef = null;
		this.hasPendingNode = false;
		this.pendingNode = null;
		this.onCloseCallback?.();
	}

	renderNode(node: ComponentChild) {
		this.renderRevision += 1;
		if (!this.contentElRef) return;
		this.pendingNode = node;
		this.hasPendingNode = true;
		render(node, this.contentElRef);
	}
}

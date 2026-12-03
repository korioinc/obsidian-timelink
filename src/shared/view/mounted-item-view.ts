import { openNoteInWorkspace } from './workspace-navigation';
import { ItemView, type App, type WorkspaceLeaf } from 'obsidian';

/** Tracks asynchronous open/close generations so stale mounts never overwrite active views. */
export class ViewRenderLifecycle {
	private generation = 0;
	private isOpen = false;

	beginOpen(): number {
		this.isOpen = true;
		this.generation += 1;
		return this.generation;
	}

	beginClose(): number {
		this.isOpen = false;
		this.generation += 1;
		return this.generation;
	}

	canRender(generation?: number): boolean {
		return this.isOpen && (generation === undefined || generation === this.generation);
	}

	canUnmount(generation: number): boolean {
		return !this.isOpen && generation === this.generation;
	}
}

export abstract class MountedItemView extends ItemView {
	private readonly mountLifecycle = new ViewRenderLifecycle();
	private mountedContainer: HTMLElement | null = null;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}

	protected abstract mountMountedView(containerEl: HTMLElement): void;
	protected abstract unmountMountedView(containerEl: HTMLElement): void;

	private resolveContentContainer(): HTMLElement | null {
		if (this.contentEl) return this.contentEl;
		const fallback = this.containerEl?.children?.item(1);
		return fallback instanceof HTMLElement ? fallback : null;
	}

	async onOpen(): Promise<void> {
		const generation = this.mountLifecycle.beginOpen();
		await Promise.resolve(super.onOpen());
		if (!this.mountLifecycle.canRender(generation)) return;
		if (this.mountedContainer) {
			this.unmountMountedView(this.mountedContainer);
			this.mountedContainer = null;
		}
		const container = this.resolveContentContainer();
		if (!container) return;
		container.empty();
		this.mountMountedView(container);
		this.mountedContainer = container;
	}

	async onClose(): Promise<void> {
		const generation = this.mountLifecycle.beginClose();
		await Promise.resolve(super.onClose());
		if (!this.mountLifecycle.canUnmount(generation)) return;
		const container = this.mountedContainer ?? this.resolveContentContainer();
		if (!container) return;
		this.unmountMountedView(container);
		this.mountedContainer = null;
	}
}

export type DatedEventItemViewPluginContext<Resource> = {
	app: App;
	calendar?: Resource;
};

export abstract class DatedEventItemView<Resource> extends MountedItemView {
	protected plugin: DatedEventItemViewPluginContext<Resource>;

	constructor(leaf: WorkspaceLeaf, plugin: DatedEventItemViewPluginContext<Resource>) {
		super(leaf);
		this.plugin = plugin;
	}

	protected abstract getNotReadyText(): string;
	protected abstract mountDatedView(
		containerEl: HTMLElement,
		app: App,
		calendar: Resource,
		onOpenNote: (path: string) => Promise<void> | void,
	): void;
	protected abstract unmountDatedView(containerEl: HTMLElement): void;

	private async openNote(path: string): Promise<void> {
		await openNoteInWorkspace(this.plugin.app, path);
	}

	protected mountMountedView(containerEl: HTMLElement): void {
		const calendar = this.plugin.calendar;
		if (!calendar) {
			containerEl.createEl('div', { text: this.getNotReadyText() });
			return;
		}
		this.mountDatedView(containerEl, this.plugin.app, calendar, (path: string) =>
			this.openNote(path),
		);
	}

	protected unmountMountedView(containerEl: HTMLElement): void {
		this.unmountDatedView(containerEl);
	}
}

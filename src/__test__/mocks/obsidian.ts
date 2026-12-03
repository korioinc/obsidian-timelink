export class App {}

export class Component {
	register(): void {}
	load(): void {}
	onload(): void {}
	unload(): void {}
	onunload(): void {}
	addChild<T>(child: T): T {
		return child;
	}
	removeChild<T>(child: T): T {
		return child;
	}
}

export class ItemView extends Component {
	leaf: unknown;
	containerEl = {};
	contentEl = {};

	constructor(leaf: unknown) {
		super();
		this.leaf = leaf;
	}
}

export class TextFileView extends ItemView {
	data = '';
	file: TFile | null = null;

	save(): Promise<void> {
		return Promise.resolve();
	}

	getState(): Record<string, unknown> {
		return {};
	}

	setState(_state: unknown, _result: unknown): Promise<void> {
		return Promise.resolve();
	}

	onPaneMenu(_menu: unknown, _source: string): void {}

	addAction(_icon: string, _title: string, _callback: () => void): Record<string, unknown> {
		return {};
	}
}

export class WorkspaceLeaf {
	view: unknown = null;

	getViewState(): { type?: string; state?: Record<string, unknown> } {
		return {};
	}

	setViewState(_state: unknown): Promise<void> {
		return Promise.resolve();
	}

	openFile(_file: unknown, _state?: unknown): Promise<void> {
		return Promise.resolve();
	}

	detach(): void {}
}

export class Modal {
	app: unknown;
	contentEl = {
		tagName: 'DIV',
		empty: () => undefined,
		createEl: () => ({}),
		createDiv: () => ({}),
	};
	titleEl = { setText: () => undefined };

	constructor(app: unknown) {
		this.app = app;
	}

	open(): void {}
	close(): void {}
}

export class Plugin extends Component {
	app: unknown;
	manifest: unknown;

	constructor(app: unknown, manifest: unknown) {
		super();
		this.app = app;
		this.manifest = manifest;
	}

	registerEvent(): void {}
	registerDomEvent(): void {}
	registerInterval(id: number): number {
		return id;
	}
	addCommand(): void {}
	addRibbonIcon(): { remove: () => void } {
		return { remove: () => undefined };
	}
	addSettingTab(): void {}
	registerExtensions(): void {}
	registerView(): void {}
	loadData(): Promise<unknown> {
		return Promise.resolve({});
	}
	saveData(): Promise<void> {
		return Promise.resolve();
	}
}

export class PluginSettingTab {
	app: unknown;
	containerEl = { empty: () => undefined };

	constructor(app: unknown) {
		this.app = app;
	}

	display(): void {}
}

export class Setting {
	setName(): this {
		return this;
	}
	setDesc(): this {
		return this;
	}
	addText(): this {
		return this;
	}
	addToggle(): this {
		return this;
	}
	addDropdown(): this {
		return this;
	}
	addButton(): this {
		return this;
	}
	addTextArea(): this {
		return this;
	}
}

export class Notice {
	constructor(_message: string) {}
}

export class Menu {
	addItem(): this {
		return this;
	}
	addSeparator(): this {
		return this;
	}
	showAtMouseEvent(): void {}
}

export class TAbstractFile {
	path = '';
	name = '';
}

export class TFile extends TAbstractFile {
	basename = '';
	extension = 'md';
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];
}

export const MarkdownRenderer = {
	render: (): Promise<void> => Promise.resolve(),
};

export function normalizePath(path: string): string {
	return path
		.replace(/\\/g, '/')
		.replace(/\/+/g, '/')
		.replace(/^\/+|\/+$/g, '');
}

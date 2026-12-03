import { Modal, Notice, type App, type TFile } from 'obsidian';

type CreateBoardAndOpenResult<TFileLike> =
	| { file: TFileLike; opened: true; openError: null }
	| { file: TFileLike; opened: false; openError: unknown };

export const createBoardAndAttemptOpen = async <TFileLike>(
	createBoard: () => Promise<TFileLike>,
	openBoard: (file: TFileLike) => Promise<void>,
): Promise<CreateBoardAndOpenResult<TFileLike>> => {
	const file = await createBoard();
	try {
		await openBoard(file);
		return { file, opened: true, openError: null };
	} catch (openError) {
		return { file, opened: false, openError };
	}
};

type CompactInputModalOptions = {
	title: string;
	fieldLabel: string;
	placeholder: string;
	submitLabel: string;
	emptyNotice: string;
	failureNotice: string;
	isOpen: () => boolean;
	onSubmit: (value: string) => Promise<void>;
};

type KanbanCreateModalPluginContext = {
	app: App;
	kanbanManager: {
		createBoard: (title: string, folderPath?: string) => Promise<TFile>;
		openBoard: (file: TFile) => Promise<void>;
	};
};

function buildCompactInputModal(modal: Modal, options: CompactInputModalOptions): void {
	const { contentEl } = modal;
	contentEl.empty();
	modal.containerEl.addClass('timelink-input-modal-container');
	modal.setTitle(options.title);

	const form = contentEl.createEl('form', {
		cls: 'flex flex-col gap-3 sm:flex-row sm:items-end',
	});

	const field = form.createEl('label', {
		cls: 'flex flex-col gap-1 flex-1',
	});
	field.createSpan({
		text: options.fieldLabel,
		cls: 'text-xs text-[color:var(--text-muted)]',
	});

	const input = field.createEl('input', {
		type: 'text',
		placeholder: options.placeholder,
		cls: 'h-9 px-2.5 rounded border border-[var(--background-modifier-border)] bg-[var(--background-primary)] text-sm text-[color:var(--text-normal)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)] sm:h-8 sm:text-xs',
	});

	const submitButton = form.createEl('button', {
		text: options.submitLabel,
		cls: 'h-8 px-3 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] text-[11px] font-semibold text-[color:var(--text-muted)] hover:text-[color:var(--text-normal)] hover:border-[var(--background-modifier-border-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--text-accent)]',
		type: 'submit',
	});
	let isSubmitting = false;

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		if (isSubmitting) return;
		void (async () => {
			const value = input.value.trim();
			if (!value) {
				new Notice(options.emptyNotice);
				return;
			}
			isSubmitting = true;
			input.disabled = true;
			submitButton.disabled = true;
			form.setAttribute('aria-busy', 'true');
			try {
				await options.onSubmit(value);
			} catch (error) {
				console.error('Failed to submit modal input', error);
				new Notice(error instanceof Error && error.message ? error.message : options.failureNotice);
				return;
			} finally {
				isSubmitting = false;
				if (options.isOpen()) {
					input.disabled = false;
					submitButton.disabled = false;
					form.removeAttribute('aria-busy');
				}
			}
			if (options.isOpen()) {
				modal.close();
			}
		})();
	});

	input.focus();
}

class KanbanCreateModal extends Modal {
	private isModalOpen = false;
	plugin: KanbanCreateModalPluginContext;
	folderPath?: string;

	constructor(plugin: KanbanCreateModalPluginContext, folderPath?: string) {
		super(plugin.app);
		this.plugin = plugin;
		this.folderPath = folderPath;
	}

	onOpen(): void {
		this.isModalOpen = true;
		buildCompactInputModal(this, {
			title: 'New kanban board',
			fieldLabel: 'Board name',
			placeholder: 'Kanban board name',
			submitLabel: 'Create',
			emptyNotice: 'Please enter a board name.',
			failureNotice: 'Failed to create kanban board.',
			isOpen: () => this.isModalOpen,
			onSubmit: async (value) => {
				const result = await createBoardAndAttemptOpen(
					() => this.plugin.kanbanManager.createBoard(value, this.folderPath),
					(file) => this.plugin.kanbanManager.openBoard(file),
				);
				if (!result.opened) {
					console.error('Created kanban board but failed to open it', result.openError);
					new Notice('Kanban board created, but it could not be opened.');
					return;
				}
				new Notice('Kanban board created.');
			},
		});
	}

	onClose(): void {
		this.isModalOpen = false;
		this.contentEl.empty();
	}
}

export function openCreateKanbanModal(
	plugin: KanbanCreateModalPluginContext,
	folderPath?: string,
): void {
	new KanbanCreateModal(plugin, folderPath).open();
}

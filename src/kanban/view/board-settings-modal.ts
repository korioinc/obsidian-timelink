import { KANBAN_BOARD_COLOR_KEY } from '../../shared/frontmatter/kanban-frontmatter';
import { normalizeHexColor } from '../../shared/utils/normalize-hex-color';
import { BOARD_VISIBILITY_SETTINGS } from '../constants';
import { isVisibilitySettingEnabled } from '../services/board-settings';
import type {
	BoardVisibilitySetting,
	KanbanBoardSettings,
	KanbanBoardSettingsView,
} from '../types';
import { Modal, Notice, Setting, type App } from 'obsidian';

type KanbanBoardModalPluginContext = {
	app: App;
};

function addVisibilityToggleSetting(
	containerEl: HTMLElement,
	settings: KanbanBoardSettings,
	view: KanbanBoardSettingsView,
	config: BoardVisibilitySetting,
	isOpen: () => boolean,
): void {
	new Setting(containerEl)
		.setName(config.name)
		.setDesc(config.description)
		.addToggle((toggle) => {
			toggle.setValue(isVisibilitySettingEnabled(settings, config.key));
			toggle.onChange(async (value) => {
				toggle.setDisabled(true);
				try {
					await view.updateBoardSettings({
						[config.key]: value ? undefined : false,
					});
				} catch (error) {
					console.error(`Failed to update ${config.key} setting`, error);
					if (isOpen()) {
						toggle.setValue(!value);
					}
					new Notice('Failed to update board setting.');
				} finally {
					if (isOpen()) {
						toggle.setDisabled(false);
					}
				}
			});
		});
}

function addBoardColorSetting(
	containerEl: HTMLElement,
	settings: KanbanBoardSettings,
	view: KanbanBoardSettingsView,
	isOpen: () => boolean,
): void {
	let pendingColor = settings[KANBAN_BOARD_COLOR_KEY] ?? '';

	new Setting(containerEl)
		.setName('Kanban color')
		.setDesc('Hex color used for the board accent (for example, #4f46e5).')
		.addText((text) => {
			text.setPlaceholder('#123456');
			if (settings[KANBAN_BOARD_COLOR_KEY]) {
				text.setValue(settings[KANBAN_BOARD_COLOR_KEY]);
			}
			const inputEl = text.inputEl;
			const inputWrapper = inputEl.parentElement;
			let previewEl: HTMLSpanElement | null = null;
			let randomButton: HTMLButtonElement | null = null;
			const randomHex = (): string =>
				`#${Math.floor(Math.random() * 0xffffff)
					.toString(16)
					.padStart(6, '0')}`;
			const setPreview = (value: string) => {
				const normalized = normalizeHexColor(value);
				if (previewEl) {
					previewEl.setCssProps({
						'--timelink-board-color': normalized ?? 'transparent',
						'--timelink-board-color-border': normalized
							? 'var(--background-modifier-border)'
							: 'var(--text-muted)',
					});
				}
			};
			if (inputWrapper) {
				previewEl = inputEl.ownerDocument.createElement('span');
				previewEl.className = 'kanban-color-preview';
				randomButton = inputEl.ownerDocument.createElement('button');
				randomButton.type = 'button';
				randomButton.className = 'kanban-color-random';
				randomButton.setText('🎲');
				randomButton.setAttribute('aria-label', 'Random color');
				randomButton.setAttribute('title', 'Random color');
				randomButton.addEventListener('click', () => {
					const next = randomHex();
					text.setValue(next);
					pendingColor = next;
					setPreview(next);
				});
				inputWrapper.insertBefore(previewEl, inputEl);
				inputWrapper.insertBefore(randomButton, inputEl);
				setPreview(text.getValue());
			}
			text.onChange((value) => {
				pendingColor = value;
				setPreview(value);
			});
		})
		.addButton((button) => {
			button.setButtonText('Apply').setCta();
			button.onClick(async () => {
				const normalized = normalizeHexColor(pendingColor);
				if (!normalized && pendingColor.trim() !== '') {
					new Notice('Please enter a valid hex color.');
					return;
				}
				button.setDisabled(true);
				try {
					await view.applyBoardColorChange(normalized ?? undefined);
				} catch (error) {
					console.error('Failed to apply board color', error);
					new Notice('Failed to apply board color.');
				} finally {
					if (isOpen()) {
						button.setDisabled(false);
					}
				}
			});
		});
}

class KanbanBoardSettingsModal extends Modal {
	private isModalOpen = false;
	view: KanbanBoardSettingsView;

	constructor(plugin: KanbanBoardModalPluginContext, view: KanbanBoardSettingsView) {
		super(plugin.app);
		this.view = view;
	}

	onOpen(): void {
		this.isModalOpen = true;
		const { contentEl } = this;
		contentEl.empty();
		this.containerEl.addClass('timelink-input-modal-container');
		this.setTitle('Board settings');

		if (!this.view.board) {
			new Notice('No kanban board is available.');
			this.close();
			return;
		}

		const settings = this.view.getBoardSettings();
		const isOpen = () => this.isModalOpen;
		addBoardColorSetting(contentEl, settings, this.view, isOpen);

		BOARD_VISIBILITY_SETTINGS.forEach((config) => {
			addVisibilityToggleSetting(contentEl, settings, this.view, config, isOpen);
		});
	}

	onClose(): void {
		this.isModalOpen = false;
		this.contentEl.empty();
	}
}

export function openBoardSettingsModal(
	plugin: KanbanBoardModalPluginContext,
	view: KanbanBoardSettingsView,
): void {
	new KanbanBoardSettingsModal(plugin, view).open();
}

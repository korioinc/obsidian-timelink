import type { TimeLinkSettingsHost } from './plugin-context';
import { DEFAULT_SETTINGS } from './settings-model';
import { App, Notice, PluginSettingTab, Setting } from 'obsidian';

export class TimeLinkSettingTab extends PluginSettingTab {
	plugin: TimeLinkSettingsHost;

	constructor(app: App, plugin: TimeLinkSettingsHost) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Enable kanban')
			.setDesc('Enable kanban board features')
			.addToggle((toggle) => {
				toggle.setValue(this.plugin.settings.enableKanban).onChange(async (value) => {
					toggle.setDisabled(true);
					try {
						await this.plugin.updateKanbanEnabled(value);
					} catch (error) {
						console.error('Failed to update kanban setting', error);
						toggle.setValue(this.plugin.settings.enableKanban);
						new Notice('Failed to update kanban setting.');
					} finally {
						toggle.setDisabled(false);
					}
				});
			});

		new Setting(containerEl)
			.setName('Calendar folder')
			.setDesc('Folder path to store calendar event notes')
			.addText((text) => {
				let commitVersion = 0;
				const commitValue = async (rawValue: string) => {
					const currentVersion = ++commitVersion;
					try {
						await this.plugin.updateCalendarFolderPath(rawValue);
						if (currentVersion === commitVersion) {
							text.setValue(this.plugin.settings.calendarFolderPath);
						}
					} catch (error) {
						console.error('Failed to update calendar folder', error);
						if (currentVersion === commitVersion) {
							text.setValue(this.plugin.settings.calendarFolderPath);
						}
						new Notice('Failed to update calendar folder.');
					}
				};

				text
					.setPlaceholder(DEFAULT_SETTINGS.calendarFolderPath)
					.setValue(this.plugin.settings.calendarFolderPath);

				text.inputEl.addEventListener('blur', () => {
					void commitValue(text.getValue());
				});
				text.inputEl.addEventListener('keydown', (event) => {
					if (event.isComposing) return;
					if (event.key !== 'Enter') return;
					event.preventDefault();
					void commitValue(text.getValue());
				});
			});
	}
}

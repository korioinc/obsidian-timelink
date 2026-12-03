import type { TimeLinkSettings } from './settings-model';
import type { App, Command, Plugin, TFile } from 'obsidian';

/** Host contract exposed to the plugin settings tab to avoid main.ts <-> settings.ts cycles. */
export interface TimeLinkSettingsHost extends Plugin {
	settings: TimeLinkSettings;
	updateKanbanEnabled(value: boolean): Promise<void>;
	updateCalendarFolderPath(value: string): Promise<void>;
}

/** Host contract exposed to Kanban command registration to avoid main.ts <-> commands/kanban.ts cycles. */
export interface TimeLinkKanbanCommandHost {
	app: App;
	settings: Pick<TimeLinkSettings, 'enableKanban'>;
	addCommand(command: Command): Command;
	kanbanManager: {
		openBoard(file: TFile): Promise<void>;
		createBoard(title: string, folderPath?: string): Promise<TFile>;
	};
}

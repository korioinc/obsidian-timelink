import { CALENDAR_VIEW_TYPE } from './calendar/constants';
import { FullNoteCalendar } from './calendar/services/model-service';
import { TimeLinkCalendarView } from './calendar/view';
import { registerKanbanCommands } from './commands/kanban';
import { GANTT_VIEW_ICON, GANTT_VIEW_TYPE } from './gantt/constants';
import { TimeLinkGanttView } from './gantt/view';
import { KANBAN_LIST_VIEW_ICON, KANBAN_LIST_VIEW_TYPE } from './kanban-list/constants';
import { TimeLinkKanbanListView } from './kanban-list/view';
import { KANBAN_ICON } from './kanban/constants';
import { KanbanWorkspaceManager } from './kanban/services/board-workspace';
import { cleanupMissingTimelinkEventProperties } from './kanban/services/startup-cleanup';
import { KanbanRibbonController } from './kanban/services/workspace-session';
import { openCreateKanbanModal } from './kanban/view/create-board-modal';
import type { TimeLinkKanbanCommandHost, TimeLinkSettingsHost } from './plugin-context';
import { TimeLinkSettingTab } from './settings';
import {
	normalizeCalendarFolderPath,
	normalizeTimeLinkSettings,
	type TimeLinkSettings,
} from './settings-model';
import { SerialTaskQueue } from './shared/utils/serial-task-queue';
import {
	openOrRevealPluginView,
	runActionWithErrorNotice,
} from './shared/view/workspace-navigation';
import { TIMELINE_VIEW_ICON, TIMELINE_VIEW_TYPE } from './timeline/constants';
import { TimeLinkTimelineView } from './timeline/view';
import { Notice, Plugin, TFile } from 'obsidian';

export default class TimeLinkPlugin
	extends Plugin
	implements TimeLinkSettingsHost, TimeLinkKanbanCommandHost
{
	settings!: TimeLinkSettings;
	calendar!: FullNoteCalendar;
	kanbanManager!: KanbanWorkspaceManager;
	private kanbanRibbons: KanbanRibbonController | null = null;
	private startupCleanupStarted = false;
	private startupCleanupAbortController: AbortController | null = null;
	private readonly settingsQueue = new SerialTaskQueue();
	private isUnloaded = false;
	private metadataCacheResolved = false;

	isKanbanEnabled(): boolean {
		return this.settings.enableKanban;
	}

	async onload() {
		this.isUnloaded = false;
		this.metadataCacheResolved = false;
		this.registerEvent(
			this.app.metadataCache.on('resolved', () => {
				this.metadataCacheResolved = true;
			}),
		);
		await this.loadSettings();
		if (this.isUnloaded) return;
		this.calendar = new FullNoteCalendar(this, this.settings.calendarFolderPath);

		this.registerView(CALENDAR_VIEW_TYPE, (leaf) => new TimeLinkCalendarView(leaf, this));
		this.registerView(TIMELINE_VIEW_TYPE, (leaf) => new TimeLinkTimelineView(leaf, this));
		this.registerView(GANTT_VIEW_TYPE, (leaf) => new TimeLinkGanttView(leaf, this));
		this.registerView(KANBAN_LIST_VIEW_TYPE, (leaf) => new TimeLinkKanbanListView(leaf, this));

		try {
			this.registerExtensions(['kanban'], 'markdown');
		} catch (error) {
			console.warn('Failed to register .kanban extension', error);
		}

		this.kanbanManager = new KanbanWorkspaceManager(this, {
			detachedViewTypesOnDisable: [GANTT_VIEW_TYPE, KANBAN_LIST_VIEW_TYPE],
		});
		this.kanbanManager.registerView();
		this.kanbanManager.registerWorkspaceHooks();

		const openCalendar = () =>
			this.openViewAction(
				CALENDAR_VIEW_TYPE,
				'tab',
				'Failed to open calendar',
				'Failed to open calendar.',
				'Unable to open calendar view.',
			);
		const openTimeline = () =>
			this.openViewAction(
				TIMELINE_VIEW_TYPE,
				'right',
				'Failed to open timeline',
				'Failed to open timeline.',
				'Unable to open timeline view.',
			);
		const openKanbanList = () =>
			this.openViewAction(
				KANBAN_LIST_VIEW_TYPE,
				'tab',
				'Failed to open kanban list',
				'Failed to open kanban list.',
				'Unable to open kanban list view.',
			);
		const openGantt = () =>
			this.openViewAction(
				GANTT_VIEW_TYPE,
				'tab',
				'Failed to open gantt',
				'Failed to open gantt.',
				'Unable to open gantt view.',
			);

		this.kanbanRibbons = new KanbanRibbonController(this, [
			{
				key: 'create-kanban-board',
				icon: KANBAN_ICON,
				title: 'Create kanban board',
				onClick: () => openCreateKanbanModal(this),
			},
			{
				key: 'open-kanban-list',
				icon: KANBAN_LIST_VIEW_ICON,
				title: 'Open kanban list',
				onClick: openKanbanList,
			},
			{
				key: 'open-gantt',
				icon: GANTT_VIEW_ICON,
				title: 'Open gantt',
				onClick: openGantt,
			},
		]);

		if (this.settings.enableKanban) {
			this.kanbanRibbons.show();
		}
		registerKanbanCommands(this);

		this.addRibbonIcon('calendar', 'Open calendar', openCalendar);
		this.addRibbonIcon(TIMELINE_VIEW_ICON, 'Open timeline', openTimeline);

		this.addCommand({
			id: 'open-calendar',
			name: 'Open calendar',
			callback: openCalendar,
		});

		this.addCommand({
			id: 'open-timeline',
			name: 'Open timeline',
			callback: openTimeline,
		});

		this.addCommand({
			id: 'open-kanban-list',
			name: 'Open kanban list',
			checkCallback: (checking) => {
				if (!this.settings.enableKanban) return false;
				if (checking) return true;
				openKanbanList();
				return true;
			},
		});

		this.addCommand({
			id: 'open-gantt',
			name: 'Open gantt',
			checkCallback: (checking) => {
				if (!this.settings.enableKanban) return false;
				if (checking) return true;
				openGantt();
				return true;
			},
		});

		this.addSettingTab(new TimeLinkSettingTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			void this.runStartupCleanupOnce();
		});

		try {
			await this.syncKanbanState();
		} catch (error) {
			console.error('Failed to sync initial kanban state', error);
		}
		if (this.isUnloaded) return;
	}

	private openViewAction(
		viewType: string,
		location: 'tab' | 'right',
		label: string,
		failureMessage: string,
		unavailableMessage: string,
	): void {
		void runActionWithErrorNotice(label, failureMessage, () =>
			openOrRevealPluginView(this.app, viewType, location, unavailableMessage),
		);
	}

	private async runStartupCleanupOnce(): Promise<void> {
		if (this.isUnloaded || this.startupCleanupStarted || !this.settings.enableKanban) return;
		this.startupCleanupStarted = true;
		const controller = new AbortController();
		this.startupCleanupAbortController = controller;
		try {
			await cleanupMissingTimelinkEventProperties(this.app, {
				signal: controller.signal,
				metadataCacheResolved: this.metadataCacheResolved,
				onNotify: (message) => {
					if (!this.isUnloaded && !controller.signal.aborted) {
						new Notice(message);
					}
				},
			});
		} catch (error) {
			console.error('Failed to clean broken TimeLink event links', error);
			if (!this.isUnloaded && !controller.signal.aborted) {
				new Notice('Failed to clean broken event links.');
			}
		} finally {
			if (this.startupCleanupAbortController === controller) {
				this.startupCleanupAbortController = null;
			}
		}
	}

	async openKanbanBoard(boardPath: string): Promise<void> {
		if (!this.settings.enableKanban) {
			new Notice('Kanban is disabled in settings.');
			return;
		}
		const target = this.app.vault.getAbstractFileByPath(boardPath);
		if (!(target instanceof TFile)) {
			new Notice('Kanban board file not found.');
			return;
		}
		await this.kanbanManager.openBoard(target);
	}

	onunload() {
		this.isUnloaded = true;
		this.startupCleanupAbortController?.abort();
		this.startupCleanupAbortController = null;
		this.kanbanRibbons?.hide();
		this.kanbanManager?.dispose();
	}

	async loadSettings() {
		this.settings = normalizeTimeLinkSettings(await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private async updateSetting<K extends keyof TimeLinkSettings>(
		key: K,
		value: TimeLinkSettings[K],
		afterSave: () => Promise<void> | void,
	): Promise<void> {
		return this.settingsQueue.run(async () => {
			if (value === this.settings[key]) return;

			const previousSettings = this.settings;
			this.settings = { ...this.settings, [key]: value };
			try {
				await this.saveSettings();
			} catch (error) {
				this.settings = previousSettings;
				throw error;
			}
			await afterSave();
		});
	}

	async updateCalendarFolderPath(value: string): Promise<void> {
		const calendarFolderPath = normalizeCalendarFolderPath(value);
		return this.updateSetting('calendarFolderPath', calendarFolderPath, () => {
			if (!this.isUnloaded) {
				this.calendar.setDirectory(calendarFolderPath);
			}
		});
	}

	async updateKanbanEnabled(enableKanban: boolean): Promise<void> {
		return this.updateSetting('enableKanban', enableKanban, async () => {
			if (!enableKanban) {
				this.startupCleanupAbortController?.abort();
			}
			if (!this.isUnloaded) {
				await this.syncKanbanState();
			}
		});
	}

	async syncKanbanState(): Promise<void> {
		if (this.isUnloaded) return;
		if (this.settings.enableKanban) {
			this.kanbanRibbons?.show();
		} else {
			this.kanbanRibbons?.hide();
		}
		await this.kanbanManager.syncEnabled(this.settings.enableKanban);
	}
}

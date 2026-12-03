import { CALENDAR_VIEW_TYPE } from '../calendar/constants.ts';
import { GANTT_VIEW_ICON, GANTT_VIEW_TYPE } from '../gantt/constants.ts';
import { KANBAN_LIST_VIEW_ICON, KANBAN_LIST_VIEW_TYPE } from '../kanban-list/constants.ts';
import { KANBAN_ICON, KANBAN_VIEW_TYPE } from '../kanban/constants.ts';
import TimeLinkPlugin from '../main.ts';
import { TIMELINE_VIEW_ICON, TIMELINE_VIEW_TYPE } from '../timeline/constants.ts';
import { type App, type Command, type PluginManifest } from 'obsidian';
import { assert, test } from 'vitest';

type RibbonCall = {
	icon: string;
	title: string;
};

const createMockApp = (options?: { throwOnMarkdownLeaves?: boolean }): App =>
	({
		metadataCache: {
			on: () => ({ event: 'resolved' }),
			getFileCache: () => null,
		},
		vault: {
			getAbstractFileByPath: () => null,
			getMarkdownFiles: () => [],
		},
		workspace: {
			on: () => ({ event: 'workspace' }),
			onLayoutReady: () => undefined,
			getLeavesOfType: (type: string) => {
				if (options?.throwOnMarkdownLeaves && type === 'markdown') {
					throw new Error('simulated workspace sync failure');
				}
				return [];
			},
			getLeaf: () => null,
			getRightLeaf: () => null,
			getMostRecentLeaf: () => null,
		},
	}) as unknown as App;

class RecordingTimeLinkPlugin extends TimeLinkPlugin {
	readonly recordedViews: string[] = [];
	readonly recordedRibbons: RibbonCall[] = [];
	readonly recordedCommands: Command[] = [];
	recordedSettingTabs = 0;

	constructor(
		app: App,
		private readonly initialData: unknown = {},
	) {
		super(app, { id: 'timelink', name: 'TimeLink' } as PluginManifest);
	}

	override registerView(type: string, viewCreator: Parameters<TimeLinkPlugin['registerView']>[1]) {
		this.recordedViews.push(type);
		return super.registerView(type, viewCreator);
	}

	override addRibbonIcon(
		icon: string,
		title: string,
		callback: (evt: MouseEvent) => unknown,
	): HTMLElement {
		this.recordedRibbons.push({ icon, title });
		void callback;
		return { remove: () => undefined } as unknown as HTMLElement;
	}

	override addCommand(command: Command): Command {
		this.recordedCommands.push(command);
		return command;
	}

	override addSettingTab(): void {
		this.recordedSettingTabs += 1;
	}

	override loadData(): Promise<unknown> {
		return Promise.resolve(this.initialData);
	}
}

void test('TimeLinkPlugin.onload registers all views, valid Lucide ribbon icons, and commands', async () => {
	const plugin = new RecordingTimeLinkPlugin(createMockApp(), { enableKanban: true });
	try {
		await plugin.onload();

		assert.sameMembers(plugin.recordedViews, [
			CALENDAR_VIEW_TYPE,
			TIMELINE_VIEW_TYPE,
			GANTT_VIEW_TYPE,
			KANBAN_LIST_VIEW_TYPE,
			KANBAN_VIEW_TYPE,
		]);
		assert.deepEqual(plugin.recordedRibbons, [
			{ icon: KANBAN_ICON, title: 'Create kanban board' },
			{ icon: KANBAN_LIST_VIEW_ICON, title: 'Open kanban list' },
			{ icon: GANTT_VIEW_ICON, title: 'Open gantt' },
			{ icon: 'calendar', title: 'Open calendar' },
			{ icon: TIMELINE_VIEW_ICON, title: 'Open timeline' },
		]);
		assert.strictEqual(KANBAN_LIST_VIEW_ICON, 'folder-kanban');
		assert.strictEqual(GANTT_VIEW_ICON, 'chart-gantt');
		assert.strictEqual(TIMELINE_VIEW_ICON, 'calendar-check');

		const commandIds = plugin.recordedCommands.map((cmd) => cmd.id);
		assert.includeMembers(commandIds, [
			'create-kanban-board',
			'open-active-kanban-board',
			'add-kanban-list',
			'open-calendar',
			'open-timeline',
			'open-kanban-list',
			'open-gantt',
		]);

		const openKanbanListCmd = plugin.recordedCommands.find((cmd) => cmd.id === 'open-kanban-list');
		const openGanttCmd = plugin.recordedCommands.find((cmd) => cmd.id === 'open-gantt');
		assert.strictEqual(openKanbanListCmd?.checkCallback?.(true), true);
		assert.strictEqual(openGanttCmd?.checkCallback?.(true), true);
		assert.strictEqual(plugin.recordedSettingTabs, 1);
	} finally {
		plugin.onunload();
	}
});

void test('TimeLinkPlugin.onload keeps calendar and timeline ribbons available if initial kanban sync throws', async () => {
	const plugin = new RecordingTimeLinkPlugin(createMockApp({ throwOnMarkdownLeaves: true }), {
		enableKanban: true,
	});
	const originalConsoleError = console.error;
	console.error = () => undefined;
	try {
		await plugin.onload();

		assert.deepEqual(
			plugin.recordedRibbons.map((ribbon) => ribbon.title),
			['Create kanban board', 'Open kanban list', 'Open gantt', 'Open calendar', 'Open timeline'],
		);
		assert.includeMembers(
			plugin.recordedCommands.map((cmd) => cmd.id),
			['open-calendar', 'open-timeline', 'open-kanban-list', 'open-gantt'],
		);
		assert.strictEqual(plugin.recordedSettingTabs, 1);
	} finally {
		console.error = originalConsoleError;
		plugin.onunload();
	}
});

void test('TimeLinkPlugin.onload disables kanban-only commands and ribbons when enableKanban is false', async () => {
	const plugin = new RecordingTimeLinkPlugin(createMockApp(), { enableKanban: false });
	try {
		await plugin.onload();

		assert.deepEqual(plugin.recordedRibbons, [
			{ icon: 'calendar', title: 'Open calendar' },
			{ icon: TIMELINE_VIEW_ICON, title: 'Open timeline' },
		]);
		const openKanbanListCmd = plugin.recordedCommands.find((cmd) => cmd.id === 'open-kanban-list');
		const openGanttCmd = plugin.recordedCommands.find((cmd) => cmd.id === 'open-gantt');
		assert.strictEqual(openKanbanListCmd?.checkCallback?.(true), false);
		assert.strictEqual(openGanttCmd?.checkCallback?.(true), false);
	} finally {
		plugin.onunload();
	}
});

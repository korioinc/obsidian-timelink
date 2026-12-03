import {
	canOfferOpenActiveKanbanBoard,
	inspectKanbanBoardFile,
	readCachedKanbanMarker,
	resolveKanbanOpenDecision,
} from '../kanban/services/board-policy';
import { KanbanView } from '../kanban/view';
import { openCreateKanbanModal } from '../kanban/view/create-board-modal';
import type { TimeLinkKanbanCommandHost } from '../plugin-context';
import { Notice, TFile } from 'obsidian';

function getActiveKanbanView(plugin: TimeLinkKanbanCommandHost): KanbanView | null {
	const activeLeaf = plugin.app.workspace.getMostRecentLeaf?.();
	if (activeLeaf?.view instanceof KanbanView) {
		return activeLeaf.view;
	}
	return plugin.app.workspace.getActiveViewOfType(KanbanView);
}

async function inspectAndOpenActiveBoard(
	plugin: TimeLinkKanbanCommandHost,
	file: TFile,
	requiresInspection: boolean,
): Promise<void> {
	if (requiresInspection) {
		let isKanban: boolean;
		try {
			const cachedMarker = readCachedKanbanMarker(plugin.app.metadataCache.getFileCache(file));
			isKanban = await inspectKanbanBoardFile(file.extension, cachedMarker, () =>
				plugin.app.vault.cachedRead(file),
			);
		} catch (error) {
			console.error('Failed to inspect active kanban board', error);
			new Notice('Failed to inspect the active file.');
			return;
		}
		if (!isKanban) {
			new Notice('The active file is not a kanban board.');
			return;
		}
	}

	try {
		await plugin.kanbanManager.openBoard(file);
	} catch (error) {
		console.error('Failed to open active kanban board', error);
		new Notice('Failed to open the kanban board.');
	}
}

export function registerKanbanCommands(plugin: TimeLinkKanbanCommandHost): void {
	plugin.addCommand({
		id: 'create-kanban-board',
		name: 'Create kanban board',
		callback: () => {
			if (!plugin.settings.enableKanban) {
				new Notice('Kanban is disabled in settings.');
				return;
			}
			openCreateKanbanModal(plugin);
		},
	});

	plugin.addCommand({
		id: 'open-active-kanban-board',
		name: 'Open active kanban board',
		checkCallback: (checking) => {
			if (!plugin.settings.enableKanban) return false;
			const file = plugin.app.workspace.getActiveFile();
			if (!(file instanceof TFile)) return false;
			const cachedMarker = readCachedKanbanMarker(plugin.app.metadataCache.getFileCache(file));
			const decision = resolveKanbanOpenDecision(file.extension, cachedMarker);
			if (!canOfferOpenActiveKanbanBoard(decision)) return false;
			if (checking) return true;
			void inspectAndOpenActiveBoard(plugin, file, decision === 'inspect');
			return true;
		},
	});

	plugin.addCommand({
		id: 'add-kanban-list',
		name: 'Add a list',
		checkCallback: (checking) => {
			if (!plugin.settings.enableKanban) return false;
			const view = getActiveKanbanView(plugin);
			if (!view) return false;
			if (checking) return true;
			view.openAddLaneForm();
			return true;
		},
	});
}

import { isFileWithPath } from '../vault/register-vault-refresh';
import { Notice, type App, type TFile, type WorkspaceLeaf } from 'obsidian';

type LeafViewState = { file?: string; filePath?: string } | undefined;
type ViewLocation = 'tab' | 'right';

const isOpenableFile = (value: unknown): value is TFile => isFileWithPath(value);

/** Runs an async action and logs/notifies user consistently on failure. */
export const runActionWithErrorNotice = async (
	label: string,
	failureMessage: string,
	action: () => Promise<unknown>,
	options: {
		notify?: (message: string) => void;
		rethrow?: boolean;
	} = {},
): Promise<void> => {
	try {
		await action();
	} catch (error) {
		console.error(label, error);
		const notify = options.notify ?? ((message: string) => new Notice(message));
		notify(failureMessage);
		if (options.rethrow) throw error;
	}
};

/** Returns the vault file path currently represented by a workspace leaf, if any. */
export function getLeafFilePath(leaf: WorkspaceLeaf): string | null {
	const state = leaf.getViewState().state as LeafViewState;
	const currentFile = (leaf.view as { file?: TFile | null } | undefined)?.file;
	return currentFile?.path ?? state?.file ?? state?.filePath ?? null;
}

/** Reveals an open markdown leaf matching `path`, or opens the note in a new tab leaf. */
export async function openNoteInWorkspace(
	app: Pick<App, 'workspace' | 'vault'>,
	path: string,
): Promise<void> {
	const existingLeaf = app.workspace
		.getLeavesOfType('markdown')
		.find((leaf) => getLeafFilePath(leaf) === path);
	if (existingLeaf) {
		await Promise.resolve(app.workspace.revealLeaf(existingLeaf));
		app.workspace.setActiveLeaf?.(existingLeaf, { focus: true });
		return;
	}

	const targetFile = app.vault.getAbstractFileByPath(path);
	if (isOpenableFile(targetFile)) {
		const nextLeaf = app.workspace.getLeaf('tab') ?? app.workspace.getLeaf(false);
		if (nextLeaf) {
			await nextLeaf.openFile(targetFile, { active: true });
			await Promise.resolve(app.workspace.revealLeaf(nextLeaf));
			app.workspace.setActiveLeaf?.(nextLeaf, { focus: true });
			return;
		}
	}

	await Promise.resolve(app.workspace.openLinkText(path, '', true));
}

const getLeafForLocation = (app: App, location: ViewLocation): WorkspaceLeaf | null => {
	if (location === 'right') {
		return app.workspace.getRightLeaf(false) ?? app.workspace.getLeaf('tab');
	}
	return app.workspace.getLeaf('tab') ?? app.workspace.getRightLeaf(false);
};

/** Reveals an existing plugin view leaf or creates one in the requested workspace pane. */
export const openOrRevealPluginView = async (
	app: App,
	viewType: string,
	location: ViewLocation,
	unavailableMessage: string,
): Promise<void> => {
	const existingLeaf = app.workspace.getLeavesOfType(viewType)[0];
	if (existingLeaf) {
		await app.workspace.revealLeaf(existingLeaf);
		return;
	}

	const leaf = getLeafForLocation(app, location);
	if (!leaf) {
		new Notice(unavailableMessage);
		return;
	}

	await leaf.setViewState({ type: viewType, active: true });
	await app.workspace.revealLeaf(leaf);
};

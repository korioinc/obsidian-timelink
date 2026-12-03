import type { DeleteEventConfirmationResult, EventLocation } from '../event/types';
import { readFrontmatterString, TIMELINK_CARD_KEY } from '../frontmatter/file-frontmatter';
import { extractFirstMarkdownOrWikiLinkPath } from '../utils/wiki-link';
import { requestConfirmationModal } from '../view/confirmation-modal';
import { TFile, type App } from 'obsidian';

export const hasLinkedCardNote = (app: App, location: EventLocation): boolean => {
	const eventFile = app.vault.getAbstractFileByPath(location.file.path);
	if (!(eventFile instanceof TFile)) return false;
	const cardLink = readFrontmatterString(app, eventFile, TIMELINK_CARD_KEY);
	const cardPath = extractFirstMarkdownOrWikiLinkPath(cardLink ?? undefined);
	if (!cardPath) return false;
	return Boolean(app.metadataCache.getFirstLinkpathDest(cardPath, eventFile.path));
};

export async function requestDeleteEventConfirmation(
	app: App,
	location: EventLocation,
	signal?: AbortSignal,
): Promise<DeleteEventConfirmationResult> {
	const result = await requestConfirmationModal(app, {
		message: 'Delete this event?',
		confirmLabel: 'Delete',
		confirmClass: 'mod-warning',
		toggleLabel: hasLinkedCardNote(app, location) ? 'Also delete linked note if empty' : undefined,
		signal,
	});
	return {
		approved: result.approved,
		deleteLinkedNote: result.toggleValue,
	};
}

import {
	TIMELINK_CARD_KEY,
	TIMELINK_EVENT_KEY,
	type FrontmatterFileLike,
	type FrontmatterMutationApp,
	removeFrontmatterKey,
	setFrontmatterValue,
} from '../../shared/frontmatter/file-frontmatter';
import { hasOnlyAllowedFrontmatterKeysAndEmptyBody } from '../../shared/frontmatter/markdown-frontmatter';
import {
	extractFirstMarkdownOrWikiLinkPath,
	sanitizeWikiLinkAlias,
} from '../../shared/utils/wiki-link';
import {
	applyEventFrontmatterWithSnapshot,
	createEventFrontmatterSnapshot,
	restoreEventFrontmatterSnapshot,
	type EventFrontmatterSnapshot,
} from './event-modification-transaction';

type Frontmatter = Record<string, unknown> | null | undefined;
type EventLinkFile = {
	path: string;
};
type LinkedCardLookupApp = {
	metadataCache: {
		getFirstLinkpathDest(path: string, sourcePath: string): FrontmatterFileLike | null;
	};
};
type BacklinkApp = FrontmatterMutationApp &
	LinkedCardLookupApp & {
		fileManager: FrontmatterMutationApp['fileManager'] & {
			generateMarkdownLink(
				file: EventLinkFile,
				sourcePath: string,
				subpath: string,
				alias: string,
			): string;
		};
	};

type SyncLinkedCardEventBacklinkParams = {
	app: BacklinkApp;
	eventFile: EventLinkFile;
	sourcePath: string;
	eventTitle: string;
	frontmatter: Frontmatter;
	rollbackSnapshot?: LinkedCardEventBacklinkSnapshot;
};

type LinkedCardEventBacklinkSnapshot = {
	file: FrontmatterFileLike | null;
	fields: EventFrontmatterSnapshot;
};

export const createLinkedCardEventBacklinkSnapshot = (): LinkedCardEventBacklinkSnapshot => ({
	file: null,
	fields: createEventFrontmatterSnapshot(),
});

type LinkedCardTrashApp = {
	metadataCache: {
		getFirstLinkpathDest(path: string, sourcePath: string): FrontmatterFileLike | null;
	};
	fileManager: FrontmatterMutationApp['fileManager'] & {
		trashFile(file: FrontmatterFileLike): Promise<void>;
	};
	vault: {
		read?(file: FrontmatterFileLike): Promise<string>;
		cachedRead(file: FrontmatterFileLike): Promise<string>;
	};
};

export const extractLinkedCardPathFromFrontmatter = (frontmatter: Frontmatter): string | null => {
	const existingCardLink =
		typeof frontmatter?.[TIMELINK_CARD_KEY] === 'string' ? frontmatter[TIMELINK_CARD_KEY] : null;
	return extractFirstMarkdownOrWikiLinkPath(existingCardLink ?? undefined);
};

export const resolveLinkedCardFileFromFrontmatter = (
	app: LinkedCardLookupApp,
	sourcePath: string,
	frontmatter: Frontmatter,
) => {
	const cardPath = extractLinkedCardPathFromFrontmatter(frontmatter);
	if (!cardPath) return null;
	return app.metadataCache.getFirstLinkpathDest(cardPath, sourcePath);
};

export const clearLinkedCardEventBacklink = async (
	app: BacklinkApp,
	sourcePath: string,
	frontmatter: Frontmatter,
): Promise<void> => {
	const cardFile = resolveLinkedCardFileFromFrontmatter(app, sourcePath, frontmatter);
	if (!cardFile) return;
	await removeFrontmatterKey(app, cardFile, TIMELINK_EVENT_KEY);
};

export const syncLinkedCardEventBacklink = async ({
	app,
	eventFile,
	sourcePath,
	eventTitle,
	frontmatter,
	rollbackSnapshot,
}: SyncLinkedCardEventBacklinkParams): Promise<void> => {
	const cardFile = resolveLinkedCardFileFromFrontmatter(app, sourcePath, frontmatter);
	if (!cardFile) return;
	const eventLink = app.fileManager.generateMarkdownLink(
		eventFile,
		cardFile.path,
		'',
		sanitizeWikiLinkAlias(eventTitle),
	);
	if (!rollbackSnapshot) {
		await setFrontmatterValue(app, cardFile, TIMELINK_EVENT_KEY, eventLink);
		return;
	}
	rollbackSnapshot.file = cardFile;
	await app.fileManager.processFrontMatter(cardFile, (cardFrontmatter) => {
		applyEventFrontmatterWithSnapshot(
			cardFrontmatter,
			{ [TIMELINK_EVENT_KEY]: eventLink },
			rollbackSnapshot.fields,
		);
	});
};

export const restoreLinkedCardEventBacklink = async (
	app: FrontmatterMutationApp,
	snapshot: LinkedCardEventBacklinkSnapshot,
): Promise<void> => {
	if (!snapshot.file || snapshot.fields.size === 0) return;
	let fullyRestored = true;
	await app.fileManager.processFrontMatter(snapshot.file, (frontmatter) => {
		fullyRestored = restoreEventFrontmatterSnapshot(frontmatter, snapshot.fields);
	});
	if (!fullyRestored) {
		throw new Error('Linked card frontmatter changed while the event was rolling back.');
	}
};

export const trashLinkedCardNoteIfBodyEmpty = async (
	app: LinkedCardTrashApp,
	sourcePath: string,
	frontmatter: Frontmatter,
): Promise<boolean> => {
	const cardFile = resolveLinkedCardFileFromFrontmatter(app, sourcePath, frontmatter);
	if (!cardFile) return false;
	const markdown =
		typeof app.vault.read === 'function'
			? await app.vault.read(cardFile)
			: await app.vault.cachedRead(cardFile);
	// Parse freshly read disk text rather than slicing with a cached frontmatterPosition offset.
	if (!hasOnlyAllowedFrontmatterKeysAndEmptyBody(markdown, [TIMELINK_EVENT_KEY])) {
		await removeFrontmatterKey(app, cardFile, TIMELINK_EVENT_KEY);
		return false;
	}
	await app.fileManager.trashFile(cardFile);
	return true;
};

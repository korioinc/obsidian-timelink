export const TIMELINK_EVENT_KEY = 'timelinkEvent';
export const TIMELINK_CARD_KEY = 'timelinkCard';

export type FrontmatterFileLike = {
	path: string;
};

export type FrontmatterMetadataApp<TFileLike extends FrontmatterFileLike = FrontmatterFileLike> = {
	metadataCache: {
		getFileCache(file: TFileLike): { frontmatter?: Record<string, unknown> } | null;
	};
};

export type FrontmatterMutationApp<TFileLike extends FrontmatterFileLike = FrontmatterFileLike> = {
	fileManager: {
		processFrontMatter(
			file: TFileLike,
			updater: (frontmatter: Record<string, unknown>) => void,
		): Promise<void>;
	};
};

const getFileFrontmatter = <TFileLike extends FrontmatterFileLike>(
	app: FrontmatterMetadataApp<TFileLike>,
	file: TFileLike,
): Record<string, unknown> | undefined => app.metadataCache.getFileCache(file)?.frontmatter;

export function readFrontmatterValue<TFileLike extends FrontmatterFileLike>(
	app: FrontmatterMetadataApp<TFileLike>,
	file: TFileLike,
	key: string,
): unknown {
	return getFileFrontmatter(app, file)?.[key];
}

export function readFrontmatterString<TFileLike extends FrontmatterFileLike>(
	app: FrontmatterMetadataApp<TFileLike>,
	file: TFileLike,
	key: string,
): string | null {
	const value = readFrontmatterValue(app, file, key);
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export async function setFrontmatterValue<TFileLike extends FrontmatterFileLike>(
	app: FrontmatterMutationApp<TFileLike>,
	file: TFileLike,
	key: string,
	value: unknown,
): Promise<void> {
	await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
		frontmatter[key] = value;
	});
}

export async function removeFrontmatterKey<TFileLike extends FrontmatterFileLike>(
	app: FrontmatterMutationApp<TFileLike>,
	file: TFileLike,
	key: string,
): Promise<void> {
	await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
		delete frontmatter[key];
	});
}

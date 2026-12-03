import type { CalendarEvent, EventLocation } from '../../shared/event/types';
import { TIMELINK_CARD_KEY } from '../../shared/frontmatter/file-frontmatter';
import {
	extractFrontmatterBody,
	parseFrontmatterValue,
} from '../../shared/frontmatter/markdown-frontmatter';
import { TFile, TFolder, normalizePath, type App } from 'obsidian';

const INVALID_FILENAME_CHARS_PATTERN = /[\\/:*?"<>|#^[\]]/g;

const sanitizeFilenameBasename = (raw: string): string => {
	const normalized = raw
		.replace(INVALID_FILENAME_CHARS_PATTERN, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/\.+$/g, '')
		.trim();
	return normalized || 'Untitled event';
};

export const buildEventFilename = (event: CalendarEvent): string => {
	const base = `${event.date ?? ''} ${event.title}`.trim();
	return `${sanitizeFilenameBasename(base)}.md`;
};

type PrintableAtom = Array<number | string> | number | string | boolean;

const stringifyYamlAtom = (value: PrintableAtom): string => {
	if (Array.isArray(value)) {
		return `[${value.map(stringifyYamlAtom).join(',')}]`;
	}
	if (typeof value === 'string') {
		return JSON.stringify(value);
	}
	return `${value}`;
};

const newFrontmatter = (fields: Partial<CalendarEvent>): string =>
	`---\n${Object.entries(fields)
		.filter(([, value]) => value !== undefined && value !== null)
		.map(([key, value]) => `${String(key)}: ${stringifyYamlAtom(value as PrintableAtom)}`)
		.join('\n')}\n---\n`;

export const buildEventFrontmatter = (event: CalendarEvent): Partial<CalendarEvent> => ({
	title: event.title,
	allDay: event.allDay,
	color: event.color,
	date: event.date,
	completed: event.completed,
	endDate: event.endDate ?? undefined,
	startTime: event.startTime,
	endTime: event.endTime,
	taskEvent: event.taskEvent,
	creator: event.creator,
});

export const buildEventNoteContents = (event: CalendarEvent, body?: string): string => {
	const frontmatter = newFrontmatter(buildEventFrontmatter(event));
	const trimmedBody = body?.trim();
	return trimmedBody ? `${frontmatter}${trimmedBody}\n` : frontmatter;
};

const joinDirectoryPath = (directory: string, filename: string): string => {
	const normalizedDir = normalizePath(directory);
	if (!normalizedDir || normalizedDir === '/') {
		return normalizePath(filename);
	}
	return normalizePath(`${normalizedDir}/${filename}`);
};

export const resolveAvailableEventPath = (
	app: Pick<App, 'vault'>,
	directory: string,
	filename: string,
	currentPath?: string,
): string => {
	const baseCandidate = joinDirectoryPath(directory, filename);
	if (baseCandidate === currentPath || !app.vault.getAbstractFileByPath(baseCandidate)) {
		return baseCandidate;
	}
	const stem = filename.replace(/\.md$/i, '');
	let suffix = 2;
	while (suffix < 1000) {
		const candidate = joinDirectoryPath(directory, `${stem} (${suffix}).md`);
		if (candidate === currentPath || !app.vault.getAbstractFileByPath(candidate)) {
			return candidate;
		}
		suffix += 1;
	}
	return joinDirectoryPath(directory, `${stem} (${Date.now()}).md`);
};

export const ensureEventFolder = async (
	app: Pick<App, 'vault'>,
	directory: string,
): Promise<TFolder> => {
	const { vault } = app;
	const existing = vault.getAbstractFileByPath(directory);
	if (existing) {
		if (!(existing instanceof TFolder)) {
			throw new Error(`${directory} is not a directory.`);
		}
		return existing;
	}

	const parts = normalizePath(directory)
		.split('/')
		.filter((part) => part.length > 0);
	let current = '';
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		const node = vault.getAbstractFileByPath(current);
		if (node) {
			if (!(node instanceof TFolder)) {
				throw new Error(`${current} is not a directory.`);
			}
			continue;
		}
		await vault.createFolder(current);
	}

	const created = vault.getAbstractFileByPath(directory);
	if (!created || !(created instanceof TFolder)) {
		throw new Error(`Cannot create folder ${directory}`);
	}
	return created;
};

export const readDeleteFrontmatter = async (
	app: Pick<App, 'metadataCache' | 'vault'>,
	target: TFile,
): Promise<Record<string, unknown> | undefined> => {
	try {
		const markdown = await app.vault.read(target);
		const body = extractFrontmatterBody(markdown);
		if (!body) return undefined;
		const cardLink = parseFrontmatterValue(body, TIMELINK_CARD_KEY);
		return cardLink ? { [TIMELINK_CARD_KEY]: cardLink } : undefined;
	} catch {
		return app.metadataCache.getFileCache(target)?.frontmatter;
	}
};

/** Tracks active queued mutations so sequential renames resolve live TFile instances reliably. */
export class EventModificationTargetTracker {
	private readonly activeFilesByPath = new Map<string, TFile>();
	private readonly pendingCounts = new Map<TFile, number>();
	private readonly trashedFiles = new WeakSet<TFile>();

	constructor(private readonly app: Pick<App, 'vault'>) {}

	private assertNoteEventLocation(location: EventLocation): void {
		if (location.lineNumber !== undefined) {
			throw new Error('Note calendar cannot handle inline events.');
		}
	}

	resolveActiveTarget(location: EventLocation): TFile {
		this.assertNoteEventLocation(location);
		const existingActive = this.activeFilesByPath.get(location.file.path);
		if (existingActive) {
			if (this.trashedFiles.has(existingActive)) {
				throw new Error(`File ${location.file.path} not found.`);
			}
			return existingActive;
		}
		const target = this.app.vault.getAbstractFileByPath(location.file.path);
		if (!target || !(target instanceof TFile) || this.trashedFiles.has(target)) {
			throw new Error(`File ${location.file.path} not found.`);
		}
		return target;
	}

	assertStillInVault(target: TFile): void {
		if (
			this.trashedFiles.has(target) ||
			this.app.vault.getAbstractFileByPath(target.path) !== target
		) {
			throw new Error(`File ${target.path} not found.`);
		}
	}

	retain(target: TFile, requestedPath: string): void {
		this.pendingCounts.set(target, (this.pendingCounts.get(target) ?? 0) + 1);
		this.activeFilesByPath.set(requestedPath, target);
		this.activeFilesByPath.set(target.path, target);
	}

	trackPath(path: string, target: TFile): void {
		this.activeFilesByPath.set(path, target);
	}

	markTrashed(target: TFile): void {
		this.trashedFiles.add(target);
	}

	release(target: TFile): void {
		const nextCount = (this.pendingCounts.get(target) ?? 1) - 1;
		if (nextCount > 0) {
			this.pendingCounts.set(target, nextCount);
			return;
		}
		this.pendingCounts.delete(target);
		for (const [path, activeTarget] of this.activeFilesByPath) {
			if (activeTarget === target) this.activeFilesByPath.delete(path);
		}
	}
}

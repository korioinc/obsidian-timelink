import type { EventServiceCalendar } from '../../shared/event/event-service';
import { parseEventCreator, toEventFromFrontmatter } from '../../shared/event/note-calendar-utils';
import type {
	CalendarEvent,
	DeleteEventOptions,
	EditableEventResponse,
	EventLocation,
} from '../../shared/event/types';
import { SerialTaskQueue } from '../../shared/utils/serial-task-queue';
import {
	clearLinkedCardEventBacklink,
	createLinkedCardEventBacklinkSnapshot,
	restoreLinkedCardEventBacklink,
	syncLinkedCardEventBacklink,
	trashLinkedCardNoteIfBodyEmpty,
} from './event-card-backlink-service';
import {
	applyEventFrontmatterWithSnapshot,
	createEventFrontmatterSnapshot,
	restoreEventFrontmatterSnapshot,
	runEventModificationTransaction,
} from './event-modification-transaction';
import {
	buildEventFilename,
	buildEventFrontmatter,
	buildEventNoteContents,
	ensureEventFolder,
	EventModificationTargetTracker,
	readDeleteFrontmatter,
	resolveAvailableEventPath,
} from './event-note-storage';
import { TFile, TFolder, normalizePath, type App } from 'obsidian';

type CalendarPluginContext = { app: App };

export class FullNoteCalendar implements EventServiceCalendar {
	private plugin: CalendarPluginContext;
	private directory: string;
	private readonly directoryChangeListeners = new Set<() => void>();
	private readonly modificationQueue = new SerialTaskQueue();
	private readonly targetTracker: EventModificationTargetTracker;

	constructor(plugin: CalendarPluginContext, directory: string) {
		this.plugin = plugin;
		this.directory = normalizePath(directory);
		this.targetTracker = new EventModificationTargetTracker(plugin.app);
	}

	getDirectory(): string {
		return this.directory;
	}

	setDirectory(directory: string): void {
		const nextDirectory = normalizePath(directory);
		if (nextDirectory === this.directory) return;
		this.directory = nextDirectory;
		this.directoryChangeListeners.forEach((listener) => listener());
	}

	onDirectoryChange(listener: () => void): () => void {
		this.directoryChangeListeners.add(listener);
		return () => this.directoryChangeListeners.delete(listener);
	}

	getEventsInFile(file: TFile): EditableEventResponse[] {
		const frontmatter = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!frontmatter) return [];
		const event = toEventFromFrontmatter(frontmatter, file.basename);
		return [[event, { file, lineNumber: undefined }]];
	}

	async getEvents(): Promise<EditableEventResponse[]> {
		const existing = this.plugin.app.vault.getAbstractFileByPath(this.directory);
		if (!existing) return [];
		if (!(existing instanceof TFolder)) {
			throw new Error(`${this.directory} is not a directory.`);
		}
		const events: EditableEventResponse[] = [];
		for (const file of existing.children) {
			if (file instanceof TFile && file.extension === 'md') {
				events.push(...this.getEventsInFile(file));
			}
		}
		return await Promise.resolve(events);
	}

	async createEvent(event: CalendarEvent, body?: string): Promise<EventLocation> {
		return this.modificationQueue.run(async () => {
			await ensureEventFolder(this.plugin.app, this.directory);
			const path = resolveAvailableEventPath(
				this.plugin.app,
				this.directory,
				buildEventFilename(event),
			);
			const file = await this.plugin.app.vault.create(path, buildEventNoteContents(event, body));
			return { file, lineNumber: undefined };
		});
	}

	async deleteEvent(location: EventLocation, options?: DeleteEventOptions): Promise<EventLocation> {
		const target = this.targetTracker.resolveActiveTarget(location);
		this.targetTracker.retain(target, location.file.path);
		try {
			return await this.modificationQueue.run(() => this.deleteResolvedEvent(target, options));
		} finally {
			this.targetTracker.release(target);
		}
	}

	private async deleteResolvedEvent(
		target: TFile,
		options?: DeleteEventOptions,
	): Promise<EventLocation> {
		this.targetTracker.assertStillInVault(target);
		const deletedLocation: EventLocation = {
			file: { path: target.path },
			lineNumber: undefined,
		};
		const frontmatter = options?.skipLinkedCardCleanup
			? undefined
			: await readDeleteFrontmatter(this.plugin.app, target);
		await this.plugin.app.fileManager.trashFile(target);
		this.targetTracker.markTrashed(target);
		if (options?.skipLinkedCardCleanup) {
			return deletedLocation;
		}

		try {
			if (options?.deleteLinkedNote) {
				await trashLinkedCardNoteIfBodyEmpty(
					this.plugin.app,
					deletedLocation.file.path,
					frontmatter,
				);
			} else {
				await clearLinkedCardEventBacklink(this.plugin.app, deletedLocation.file.path, frontmatter);
			}
		} catch (error) {
			console.error(
				`Event note was deleted, but linked card cleanup failed: ${deletedLocation.file.path}`,
				error,
			);
			options?.onLinkedCardCleanupError?.(error);
		}
		return deletedLocation;
	}

	async modifyEvent(
		location: EventLocation,
		newEvent: CalendarEvent,
		updateCacheWithLocation: (loc: EventLocation) => void,
	): Promise<void> {
		const target = this.targetTracker.resolveActiveTarget(location);
		this.targetTracker.retain(target, location.file.path);
		try {
			await this.modificationQueue.run(() =>
				this.modifyResolvedEvent(target, newEvent, updateCacheWithLocation),
			);
		} finally {
			this.targetTracker.release(target);
		}
	}

	private async modifyResolvedEvent(
		target: TFile,
		newEvent: CalendarEvent,
		updateCacheWithLocation: (loc: EventLocation) => void,
	): Promise<void> {
		this.targetTracker.assertStillInVault(target);
		const sourcePath = target.path;
		this.targetTracker.trackPath(sourcePath, target);
		let liveFrontmatter: Record<string, unknown> | undefined =
			this.plugin.app.metadataCache.getFileCache(target)?.frontmatter;

		const parentPath = target.parent?.path ?? this.directory;
		const newPath = resolveAvailableEventPath(
			this.plugin.app,
			parentPath,
			buildEventFilename(newEvent),
			sourcePath,
		);
		const newLocation: EventLocation = {
			file: { path: newPath },
			lineNumber: undefined,
		};
		const backlinkSnapshot = createLinkedCardEventBacklinkSnapshot();
		const eventFrontmatterSnapshot = createEventFrontmatterSnapshot();
		await runEventModificationTransaction({
			target,
			sourcePath,
			nextPath: newPath,
			rename: (path) => this.plugin.app.vault.rename(target, path),
			writeFrontmatter: () =>
				this.plugin.app.fileManager.processFrontMatter(
					target,
					(frontmatter: Record<string, unknown>) => {
						const eventFrontmatter = buildEventFrontmatter({
							...newEvent,
							creator: parseEventCreator(frontmatter.creator) ?? newEvent.creator,
						});
						applyEventFrontmatterWithSnapshot(
							frontmatter,
							eventFrontmatter,
							eventFrontmatterSnapshot,
						);
						liveFrontmatter = { ...frontmatter };
					},
				),
			syncBacklink: () =>
				syncLinkedCardEventBacklink({
					app: this.plugin.app,
					eventFile: target,
					sourcePath,
					eventTitle: newEvent.title,
					frontmatter: liveFrontmatter,
					rollbackSnapshot: backlinkSnapshot,
				}),
			restoreBacklink: () => restoreLinkedCardEventBacklink(this.plugin.app, backlinkSnapshot),
			restoreEvent: async () => {
				if (eventFrontmatterSnapshot.size === 0) return;
				let fullyRestored = true;
				await this.plugin.app.fileManager.processFrontMatter(
					target,
					(frontmatter: Record<string, unknown>) => {
						fullyRestored = restoreEventFrontmatterSnapshot(frontmatter, eventFrontmatterSnapshot);
					},
				);
				if (!fullyRestored) {
					throw new Error('Event frontmatter changed while the modification was rolling back.');
				}
			},
			onCommitted: () => {
				this.targetTracker.trackPath(newPath, target);
				updateCacheWithLocation(newLocation);
			},
			onRollbackFailed: (currentPath) => {
				this.targetTracker.trackPath(currentPath, target);
				updateCacheWithLocation({ file: { path: currentPath }, lineNumber: undefined });
			},
		});
	}
}

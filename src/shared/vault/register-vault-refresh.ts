import type { EventRef, MetadataCache, TAbstractFile, Vault } from 'obsidian';

export type TFileLike = {
	path: string;
	basename: string;
	extension?: string;
	parent?: { path?: string | null } | null;
	stat?: { mtime?: number };
};

const isAbstractFileLike = (value: unknown): value is TAbstractFile =>
	typeof value === 'object' &&
	value !== null &&
	typeof (value as { path?: unknown }).path === 'string';

export const isFileWithPath = (value: unknown): value is { path: string } => {
	if (!isAbstractFileLike(value)) return false;
	return !Array.isArray((value as { children?: unknown }).children);
};

export const isTFileLike = (value: unknown): value is TFileLike => {
	if (!isFileWithPath(value)) return false;
	return typeof (value as { basename?: unknown }).basename === 'string';
};

type VaultRefreshEvent =
	| {
			event: 'create' | 'modify' | 'delete' | 'rename' | 'metadata';
			file: TAbstractFile;
			oldPath?: string;
	  }
	| {
			event: 'resolved';
	  };

type MetadataCacheLike = Pick<MetadataCache, 'on' | 'offref'> & {
	off?: (name: string, callback: (...args: unknown[]) => unknown) => void;
	initialized?: boolean;
	resolved?: boolean;
};

type VaultRefreshOptions = {
	vault: Vault;
	metadataCache?: MetadataCacheLike;
	shouldRefresh: (event: VaultRefreshEvent) => boolean;
	onReload: () => void;
};

type VaultWithOptionalOffref = Vault & {
	offref?: (ref: EventRef) => void;
};

type DirectoryProvider = string | (() => string);

type VaultPathSource =
	| Vault
	| {
			vault: Vault;
			metadataCache?: Pick<MetadataCache, 'on' | 'offref'>;
	  };

export const normalizeVaultPath = (value: string): string =>
	value
		.trim()
		.replace(/\\/g, '/')
		.replace(/\/+/g, '/')
		.replace(/^\/|\/$/g, '');

export const isPathInDirectory = (path: string | null | undefined, directory: string): boolean => {
	if (!path) return false;
	const normalizedPath = normalizeVaultPath(path);
	const normalizedDirectory = normalizeVaultPath(directory);
	if (!normalizedDirectory) return false;
	return (
		normalizedPath === normalizedDirectory || normalizedPath.startsWith(`${normalizedDirectory}/`)
	);
};

export function registerVaultRefresh({
	vault,
	metadataCache,
	shouldRefresh,
	onReload,
}: VaultRefreshOptions): () => void {
	const vaultEmitter = vault as VaultWithOptionalOffref;
	const cleanups: Array<() => void> = [];
	let pendingInitialResolve = metadataCache
		? metadataCache.initialized !== true && metadataCache.resolved !== true
		: false;
	let pendingRelevantResolve = false;

	const emitFileEvent = (
		event: 'create' | 'modify' | 'delete' | 'rename' | 'metadata',
		file: unknown,
		oldPath?: unknown,
	) => {
		if (!isAbstractFileLike(file)) return;
		const normalizedOldPath = typeof oldPath === 'string' ? oldPath : undefined;
		if (!shouldRefresh({ event, file, oldPath: normalizedOldPath })) return;
		pendingRelevantResolve = true;
		onReload();
	};

	const listenVault = (
		event: 'create' | 'modify' | 'delete' | 'rename',
		handler: (...args: unknown[]) => void,
	) => {
		const ref = vault.on(event as 'create', handler as (file: TAbstractFile) => unknown) as
			| EventRef
			| undefined;
		cleanups.push(() => {
			if (ref && typeof vaultEmitter.offref === 'function') {
				vaultEmitter.offref(ref);
			} else {
				vault.off(event, handler);
			}
		});
	};

	listenVault('create', (file) => emitFileEvent('create', file));
	listenVault('modify', (file) => emitFileEvent('modify', file));
	listenVault('delete', (file) => emitFileEvent('delete', file));
	listenVault('rename', (file, oldPath) => emitFileEvent('rename', file, oldPath));

	if (metadataCache) {
		const onChanged = (file: unknown) => emitFileEvent('metadata', file);
		const onResolved = () => {
			const shouldCheckResolved = pendingInitialResolve || pendingRelevantResolve;
			pendingInitialResolve = false;
			pendingRelevantResolve = false;
			if (shouldCheckResolved && shouldRefresh({ event: 'resolved' })) {
				onReload();
			}
		};
		const listenMetadata = (
			event: 'changed' | 'resolved',
			handler: (...args: unknown[]) => void,
		) => {
			const ref = metadataCache.on(event as 'changed', handler) as EventRef | undefined;
			cleanups.push(() => {
				if (ref && typeof metadataCache.offref === 'function') {
					metadataCache.offref(ref);
				} else {
					metadataCache.off?.(event, handler);
				}
			});
		};
		listenMetadata('changed', onChanged);
		listenMetadata('resolved', onResolved);
	}

	return () => {
		for (const cleanup of cleanups) {
			cleanup();
		}
	};
}

export const registerVaultPathRefresh = (
	source: VaultPathSource,
	directory: DirectoryProvider,
	onReload: () => void,
): (() => void) => {
	const vault = 'vault' in source ? source.vault : source;
	const metadataCache = 'vault' in source ? source.metadataCache : undefined;

	return registerVaultRefresh({
		vault,
		metadataCache,
		shouldRefresh: (event) => {
			if (event.event === 'resolved') return true;
			const currentDirectory = typeof directory === 'function' ? directory() : directory;
			return (
				isPathInDirectory(event.file.path, currentDirectory) ||
				isPathInDirectory(event.oldPath, currentDirectory)
			);
		},
		onReload,
	});
};

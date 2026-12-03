import type {
	FrontmatterFileLike,
	FrontmatterMetadataApp,
	FrontmatterMutationApp,
} from '../../shared/frontmatter/file-frontmatter';
import {
	KANBAN_BOARD_COLOR_KEY,
	readKanbanBoardColorFromMarkdown,
	readKanbanBoardFrontmatter,
} from '../../shared/frontmatter/kanban-frontmatter';
import { extractFrontmatterBody } from '../../shared/frontmatter/markdown-frontmatter';
import {
	KANBAN_SETTINGS_FOOTER_END,
	KANBAN_SETTINGS_FOOTER_HEADER,
} from '../../shared/kanban/board-markdown-scan';
import { BOARD_VISIBILITY_SETTINGS } from '../constants';
import type { BoardVisibilitySettingKey, KanbanBoardSettings } from '../types';

export type KanbanViewMode = 'board' | 'table' | 'list';

const KANBAN_VIEW_MODES: readonly KanbanViewMode[] = ['board', 'table', 'list'] as const;

const RECOGNIZED_FOOTER_KEYS = new Set<string>([
	KANBAN_BOARD_COLOR_KEY,
	...BOARD_VISIBILITY_SETTINGS.map((setting) => setting.key),
]);

const FORBIDDEN_FOOTER_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const DEFAULT_VISIBILITY_SETTINGS: Record<BoardVisibilitySettingKey, boolean> =
	BOARD_VISIBILITY_SETTINGS.reduce<Record<BoardVisibilitySettingKey, boolean>>(
		(acc, setting) => {
			acc[setting.key] = setting.defaultValue;
			return acc;
		},
		{} as Record<BoardVisibilitySettingKey, boolean>,
	);

const DEFAULT_KANBAN_BOARD_SETTINGS: Record<BoardVisibilitySettingKey, boolean> &
	Pick<KanbanBoardSettings, typeof KANBAN_BOARD_COLOR_KEY> = {
	...DEFAULT_VISIBILITY_SETTINGS,
	[KANBAN_BOARD_COLOR_KEY]: undefined,
};

export function normalizeBoardSettings(
	settings?: Partial<KanbanBoardSettings>,
): KanbanBoardSettings {
	const filtered: KanbanBoardSettings = {};
	if (!settings) {
		return { ...DEFAULT_KANBAN_BOARD_SETTINGS };
	}

	if (typeof settings[KANBAN_BOARD_COLOR_KEY] === 'string') {
		filtered[KANBAN_BOARD_COLOR_KEY] = settings[KANBAN_BOARD_COLOR_KEY];
	}
	BOARD_VISIBILITY_SETTINGS.forEach((visibilitySetting) => {
		const key = visibilitySetting.key;
		const value = settings[key];
		if (typeof value === 'boolean') {
			filtered[key] = value;
		}
	});

	return {
		...DEFAULT_KANBAN_BOARD_SETTINGS,
		...filtered,
	};
}

export function getBoardSettingsOverrides(settings: KanbanBoardSettings): KanbanBoardSettings {
	const overrides: KanbanBoardSettings = {};
	BOARD_VISIBILITY_SETTINGS.forEach((visibilitySetting) => {
		const key = visibilitySetting.key;
		const value = settings[key];
		if (typeof value === 'boolean' && value !== visibilitySetting.defaultValue) {
			overrides[key] = value;
		}
	});
	return overrides;
}

export function parseBoardSettingsFooterWithExtras(jsonText: string | null): {
	settings: KanbanBoardSettings;
	preservedFooterKeys: Record<string, unknown>;
} {
	if (!jsonText) {
		return { settings: normalizeBoardSettings(), preservedFooterKeys: {} };
	}
	try {
		const parsed: unknown = JSON.parse(jsonText);
		if (!isRecord(parsed)) {
			return { settings: normalizeBoardSettings(), preservedFooterKeys: {} };
		}
		const preservedFooterKeys: Record<string, unknown> = {};
		Object.entries(parsed).forEach(([key, value]) => {
			if (!RECOGNIZED_FOOTER_KEYS.has(key) && !FORBIDDEN_FOOTER_KEYS.has(key)) {
				preservedFooterKeys[key] = value;
			}
		});
		const withoutColor: KanbanBoardSettings = {};
		BOARD_VISIBILITY_SETTINGS.forEach((visibilitySetting) => {
			const key = visibilitySetting.key;
			const value = parsed[key];
			if (typeof value === 'boolean') {
				withoutColor[key] = value;
			}
		});
		return {
			settings: normalizeBoardSettings(withoutColor),
			preservedFooterKeys,
		};
	} catch {
		return { settings: normalizeBoardSettings(), preservedFooterKeys: {} };
	}
}

export function serializeBoardSettingsFooter(
	settings: KanbanBoardSettings,
	preservedFooterKeys?: Record<string, unknown>,
): string | null {
	const payload: Record<string, unknown> = {
		...(preservedFooterKeys ?? {}),
		...getBoardSettingsOverrides(settings),
	};
	if (Object.keys(payload).length === 0) return null;
	return [
		'',
		'',
		KANBAN_SETTINGS_FOOTER_HEADER,
		'```',
		JSON.stringify(payload),
		'```',
		KANBAN_SETTINGS_FOOTER_END,
	].join('\n');
}

export function isVisibilitySettingEnabled(
	settings: KanbanBoardSettings | undefined,
	key: BoardVisibilitySettingKey,
): boolean {
	const normalized = settings ?? normalizeBoardSettings();
	return normalized[key] !== false;
}

export function resolveBoardColor(
	app: FrontmatterMetadataApp,
	file: FrontmatterFileLike | null | undefined,
	markdown: string,
): string | undefined {
	const markdownColor = readKanbanBoardColorFromMarkdown(markdown);
	if (markdownColor !== undefined) {
		return markdownColor;
	}
	// Live YAML frontmatter without this key means the color was cleared or absent; avoid stale cache.
	if (extractFrontmatterBody(markdown) !== undefined) {
		return undefined;
	}
	if (!file) return undefined;
	return readKanbanBoardFrontmatter(app.metadataCache.getFileCache(file)?.frontmatter).kanbanColor;
}

export async function updateFrontmatterColor(
	app: FrontmatterMutationApp,
	file: FrontmatterFileLike,
	key: string,
	color: string | undefined,
): Promise<void> {
	const targetLower = key.toLowerCase();
	await app.fileManager.processFrontMatter(file, (frontmatter) => {
		for (const existingKey of Object.keys(frontmatter)) {
			if (existingKey.toLowerCase() === targetLower && (!color || existingKey !== key)) {
				delete frontmatter[existingKey];
			}
		}
		if (color) {
			frontmatter[key] = color;
		}
	});
}

const isKanbanViewMode = (value: unknown): value is KanbanViewMode =>
	typeof value === 'string' && KANBAN_VIEW_MODES.includes(value as KanbanViewMode);

export const resolveKanbanViewMode = (value: unknown, fallback: KanbanViewMode): KanbanViewMode => {
	return isKanbanViewMode(value) ? value : fallback;
};

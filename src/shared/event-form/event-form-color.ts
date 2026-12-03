import { normalizeHexColor } from '../utils/normalize-hex-color';

const DEFAULT_EVENT_COLOR_FALLBACK = '#7850FF';

export const EXTRA_COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6'];

const getRuntimeDocument = (): Document | null => {
	if (typeof window === 'undefined') return null;
	return window.activeDocument ?? window.document;
};

const clampByte = (value: number): number => Math.min(255, Math.max(0, Math.round(value)));

export const cssColorToHex = (color: string): string => {
	const directHex = normalizeHexColor(color);
	if (directHex) return directHex;

	const runtimeDocument = getRuntimeDocument();
	if (!runtimeDocument) return DEFAULT_EVENT_COLOR_FALLBACK;
	const canvas = runtimeDocument.createElement('canvas');
	const ctx = canvas.getContext('2d');
	if (!ctx) return DEFAULT_EVENT_COLOR_FALLBACK;
	ctx.fillStyle = color;
	const normalized = ctx.fillStyle;
	if (typeof normalized !== 'string') return DEFAULT_EVENT_COLOR_FALLBACK;

	if (normalized.startsWith('#')) {
		return normalizeHexColor(normalized) ?? DEFAULT_EVENT_COLOR_FALLBACK;
	}
	if (!normalized.toLowerCase().startsWith('rgb')) {
		return DEFAULT_EVENT_COLOR_FALLBACK;
	}
	const match = normalized.match(/\d+(?:\.\d+)?/g);
	if (!match || match.length < 3) {
		return DEFAULT_EVENT_COLOR_FALLBACK;
	}
	const [r = 0, g = 0, b = 0] = match.slice(0, 3).map((value) => clampByte(Number(value)));
	const toTwo = (value: number) => value.toString(16).padStart(2, '0');
	return `#${toTwo(r)}${toTwo(g)}${toTwo(b)}`.toUpperCase();
};

export const getDefaultEventColorHex = (): string => {
	const runtimeDocument = getRuntimeDocument();
	if (!runtimeDocument?.body) return DEFAULT_EVENT_COLOR_FALLBACK;
	const value =
		runtimeDocument.defaultView
			?.getComputedStyle(runtimeDocument.body)
			.getPropertyValue('--interactive-accent') ?? '';
	if (!value.trim()) return DEFAULT_EVENT_COLOR_FALLBACK;
	return cssColorToHex(value);
};

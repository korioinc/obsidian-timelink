const TOP_LEVEL_KEY_LINE_PATTERN =
	/^(?:"((?:\\.|[^"\\])+)"|'((?:''|[^'])+)'|([^\s:#\-?][^\r\n:]*?))[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/;
const BLOCK_SCALAR_HEADER_PATTERN = /^[ \t]*[|>][+-]?\d*[ \t]*(?:#.*)?$/;

type FrontmatterMatch = {
	body: string;
	endOffset: number;
};

export const normalizeMarkdownNewlines = (value: string): string =>
	value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

export const extractFrontmatterMatch = (markdown: string): FrontmatterMatch | null => {
	const normalized = normalizeMarkdownNewlines(markdown);
	const lines = normalized.split('\n');
	if (!/^---[ \t]*$/.test(lines[0] ?? '')) return null;

	let offset = (lines[0]?.length ?? 0) + 1;
	const bodyLines: string[] = [];
	for (let i = 1; i < lines.length; i += 1) {
		const line = lines[i] ?? '';
		if (/^(?:---|\.\.\.)[ \t]*$/.test(line)) {
			const hasNewlineAfterFence = i < lines.length - 1;
			const endOffset = offset + line.length + (hasNewlineAfterFence ? 1 : 0);
			return {
				body: bodyLines.join('\n'),
				endOffset,
			};
		}
		bodyLines.push(line);
		offset += line.length + 1;
	}
	return null;
};

export const extractFrontmatterBody = (markdown: string): string | undefined =>
	extractFrontmatterMatch(markdown)?.body;

const isLikelyYamlFrontmatterBody = (frontmatterBody: string): boolean => {
	const lines = normalizeMarkdownNewlines(frontmatterBody).split('\n');
	let sawKeyOrComment = false;
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		if (trimmed.startsWith('#')) {
			sawKeyOrComment = true;
			continue;
		}
		if (TOP_LEVEL_KEY_LINE_PATTERN.test(line)) {
			sawKeyOrComment = true;
			continue;
		}
		if (/^[ \t]+/.test(line) && sawKeyOrComment) {
			continue;
		}
		if (/^-(?:[ \t]+.*|[ \t]*)$/.test(line) && sawKeyOrComment) {
			continue;
		}
		return false;
	}
	return true;
};

export const stripFrontmatterBlock = (markdown: string): string => {
	const normalized = normalizeMarkdownNewlines(markdown);
	const match = extractFrontmatterMatch(normalized);
	if (!match || !isLikelyYamlFrontmatterBody(match.body)) {
		return normalized;
	}
	return normalized.slice(match.endOffset);
};

const stripUnquotedComment = (raw: string): string => {
	let quote: '"' | "'" | null = null;
	let escaped = false;
	for (let i = 0; i < raw.length; i += 1) {
		const ch = raw[i];
		if (quote === '"') {
			if (escaped) {
				escaped = false;
				continue;
			}
			if (ch === '\\') {
				escaped = true;
				continue;
			}
			if (ch === '"') quote = null;
			continue;
		}
		if (quote === "'") {
			if (ch === "'") {
				if (raw[i + 1] === "'") {
					i += 1;
					continue;
				}
				quote = null;
			}
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1] ?? ''))) {
			return raw.slice(0, i).trim();
		}
	}
	return raw.trim();
};

const unquoteYamlScalar = (value: string): string => {
	if (value.length >= 2) {
		if (value.startsWith('"') && value.endsWith('"')) {
			return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
		}
		if (value.startsWith("'") && value.endsWith("'")) {
			return value.slice(1, -1).replace(/''/g, "'").trim();
		}
	}
	return value.trim();
};

const extractMatchedKey = (match: RegExpExecArray): string => {
	if (match[1] !== undefined) {
		return match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
	}
	if (match[2] !== undefined) {
		return match[2].replace(/''/g, "'").trim();
	}
	return (match[3] ?? '').trim();
};

const collectTopLevelFrontmatterEntries = (
	frontmatterBody: string,
): Array<{ key: string; rawValue: string }> => {
	const entries: Array<{ key: string; rawValue: string }> = [];
	const lines = normalizeMarkdownNewlines(frontmatterBody).split('\n');
	let inBlockScalar = false;

	for (const line of lines) {
		if (inBlockScalar) {
			if (!line.trim() || /^[ \t]+/.test(line)) {
				continue;
			}
			inBlockScalar = false;
		}
		if (!line.trim() || /^[ \t]*#/.test(line) || /^[ \t]+/.test(line)) {
			continue;
		}
		const match = TOP_LEVEL_KEY_LINE_PATTERN.exec(line);
		if (!match) continue;
		const key = extractMatchedKey(match);
		if (!key) continue;
		const rawRest = match[4] ?? '';
		if (BLOCK_SCALAR_HEADER_PATTERN.test(rawRest)) {
			entries.push({ key, rawValue: '' });
			inBlockScalar = true;
			continue;
		}
		entries.push({ key, rawValue: rawRest });
	}
	return entries;
};

export const collectTopLevelFrontmatterKeys = (frontmatterBody: string): string[] => {
	return collectTopLevelFrontmatterEntries(frontmatterBody).map((entry) => entry.key);
};

export const hasOnlyAllowedFrontmatterKeysAndEmptyBody = (
	markdown: string,
	allowedKeys: readonly string[] = [],
): boolean => {
	if (stripFrontmatterBlock(markdown).trim()) return false;
	const frontmatterBody = extractFrontmatterBody(markdown);
	if (!frontmatterBody) return true;
	const allowed = new Set(allowedKeys);
	return collectTopLevelFrontmatterKeys(frontmatterBody).every((key) => allowed.has(key));
};

export const parseFrontmatterValue = (
	frontmatterBody: string,
	key: string,
	options: { caseInsensitive?: boolean } = {},
): string | undefined => {
	const targetKey = options.caseInsensitive ? key.toLowerCase() : key;
	for (const entry of collectTopLevelFrontmatterEntries(frontmatterBody)) {
		const candidateKey = options.caseInsensitive ? entry.key.toLowerCase() : entry.key;
		if (candidateKey !== targetKey) continue;
		const withoutComment = stripUnquotedComment(entry.rawValue);
		if (!withoutComment) return undefined;
		const unquoted = unquoteYamlScalar(withoutComment);
		return unquoted || undefined;
	}
	return undefined;
};

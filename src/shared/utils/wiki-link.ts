type WikiLinkParts = {
	path: string;
	subpath: string;
	alias: string | null;
};

const normalizeLinktext = (linktext: string): string => {
	const trimmed = linktext.trim();
	if (trimmed.startsWith('[[') && trimmed.endsWith(']]')) {
		return trimmed.slice(2, -2).trim();
	}
	return trimmed;
};

const findFirstUnescapedPipe = (value: string): number => {
	let backslashCount = 0;
	for (let i = 0; i < value.length; i += 1) {
		const ch = value[i];
		if (ch === '\\') {
			backslashCount += 1;
			continue;
		}
		if (ch === '|' && backslashCount % 2 === 0) {
			return i;
		}
		backslashCount = 0;
	}
	return -1;
};

export const unescapeWikiSegment = (value: string): string =>
	value.replace(/\\([\\|[\]])/g, '$1').trim();

export const parseWikiLinkParts = (linktext: string): WikiLinkParts | null => {
	const normalized = normalizeLinktext(linktext);
	if (!normalized) return null;

	const pipeIndex = findFirstUnescapedPipe(normalized);
	const targetRaw = pipeIndex === -1 ? normalized : normalized.slice(0, pipeIndex);
	const aliasRaw = pipeIndex === -1 ? undefined : normalized.slice(pipeIndex + 1);
	const target = unescapeWikiSegment(targetRaw);
	if (!target) return null;

	const hashIndex = target.indexOf('#');
	const path = (hashIndex === -1 ? target : target.slice(0, hashIndex)).trim();
	if (!path) return null;

	const subpath = hashIndex === -1 ? '' : target.slice(hashIndex).trim();
	const alias = aliasRaw !== undefined ? unescapeWikiSegment(aliasRaw) || null : null;
	return { path, subpath, alias };
};

export const extractWikiLinkPath = (linktext: string): string | null =>
	parseWikiLinkParts(linktext)?.path ?? null;

export const extractWikiLinkSubpath = (linktext: string): string =>
	parseWikiLinkParts(linktext)?.subpath ?? '';

export function sanitizeWikiLinkAlias(alias: string): string {
	return alias
		.replace(/[\r\n]+/g, ' ')
		.replace(/\\/g, '\\\\')
		.replace(/\|/g, '\\|')
		.replace(/\[/g, '\\[')
		.replace(/\]/g, '\\]')
		.trim();
}

type ParsedMarkdownLink = {
	index: number;
	endIndex: number;
	label: string;
	rawTarget: string;
};

type WikiLinkSpan = {
	index: number;
	endIndex: number;
	linktext: string;
	path: string;
};

type InlineLinkSpan =
	| ({ kind: 'wiki' } & WikiLinkSpan)
	| ({ kind: 'markdown'; path: string } & ParsedMarkdownLink);

const findClosingDoubleBracket = (value: string, contentStart: number): number => {
	let singleBracketDepth = 0;
	for (let j = contentStart; j < value.length - 1; j += 1) {
		const ch = value[j];
		if (ch === '\r' || ch === '\n') return -1;
		if (ch === '\\') {
			j += 1;
			continue;
		}
		if (ch === '[') {
			if (value[j + 1] === '[') return -1;
			singleBracketDepth += 1;
			continue;
		}
		if (ch === ']') {
			if (singleBracketDepth > 0 && (value[j + 1] !== ']' || value[j + 2] === ']')) {
				singleBracketDepth -= 1;
				continue;
			}
			if (value[j + 1] === ']') {
				return j;
			}
		}
	}
	return -1;
};

const findClosingBracket = (value: string, openIndex: number): number => {
	let depth = 1;
	for (let i = openIndex + 1; i < value.length; i += 1) {
		const ch = value[i];
		if (ch === '\r' || ch === '\n') return -1;
		if (ch === '\\') {
			i += 1;
			continue;
		}
		if (ch === '[') {
			depth += 1;
		} else if (ch === ']') {
			depth -= 1;
			if (depth === 0) return i;
		}
	}
	return -1;
};

const parseAngleBracketLinkDestination = (
	value: string,
	destStart: number,
): { endIndex: number; rawTarget: string } | null => {
	let angleEnd = -1;
	for (let j = destStart + 1; j < value.length; j += 1) {
		const ch = value[j];
		if (ch === '\r' || ch === '\n' || ch === '<') break;
		if (ch === '\\') {
			j += 1;
			continue;
		}
		if (ch === '>') {
			angleEnd = j;
			break;
		}
	}
	if (angleEnd === -1) return null;
	const rawTarget = value.slice(destStart, angleEnd + 1);
	let after = angleEnd + 1;
	while (after < value.length && (value[after] === ' ' || value[after] === '\t')) after += 1;
	if (after < value.length && (value[after] === '"' || value[after] === "'")) {
		const quote = value[after];
		let closedQuote = -1;
		for (let j = after + 1; j < value.length; j += 1) {
			const ch = value[j];
			if (ch === '\r' || ch === '\n') break;
			if (ch === '\\') {
				j += 1;
				continue;
			}
			if (ch === quote) {
				closedQuote = j;
				break;
			}
		}
		if (closedQuote === -1) return null;
		after = closedQuote + 1;
		while (after < value.length && (value[after] === ' ' || value[after] === '\t')) after += 1;
	}
	if (value[after] !== ')') return null;
	return { endIndex: after + 1, rawTarget };
};

const scanParenDestination = (
	value: string,
	destStart: number,
	allowQuotedTitle: boolean,
): { endIndex: number; rawTarget: string; unclosedQuote: boolean } | null => {
	let parenDepth = 0;
	let quote: '"' | "'" | null = null;
	for (let j = destStart; j < value.length; j += 1) {
		const ch = value[j];
		if (ch === '\r' || ch === '\n') {
			break;
		}
		if (quote !== null) {
			if (ch === '\\') {
				j += 1;
				continue;
			}
			if (ch === quote) {
				let after = j + 1;
				while (after < value.length && (value[after] === ' ' || value[after] === '\t')) {
					after += 1;
				}
				if (parenDepth === 0 && value[after] === ')') {
					return {
						endIndex: after + 1,
						rawTarget: value.slice(destStart, after),
						unclosedQuote: false,
					};
				}
				return { endIndex: -1, rawTarget: '', unclosedQuote: true };
			}
			continue;
		}
		if (ch === '\\') {
			j += 1;
			continue;
		}
		if (
			allowQuotedTitle &&
			parenDepth === 0 &&
			(ch === '"' || ch === "'") &&
			j > destStart &&
			(value[j - 1] === ' ' || value[j - 1] === '\t')
		) {
			quote = ch;
			continue;
		}
		if (ch === '(') {
			parenDepth += 1;
		} else if (ch === ')') {
			if (parenDepth > 0) {
				parenDepth -= 1;
			} else {
				return {
					endIndex: j + 1,
					rawTarget: value.slice(destStart, j),
					unclosedQuote: false,
				};
			}
		}
	}
	if (quote !== null) {
		return { endIndex: -1, rawTarget: '', unclosedQuote: true };
	}
	return null;
};

const parseParenLinkDestination = (
	value: string,
	destStart: number,
): { endIndex: number; rawTarget: string } | null => {
	const quotedAttempt = scanParenDestination(value, destStart, true);
	if (quotedAttempt && !quotedAttempt.unclosedQuote) {
		return { endIndex: quotedAttempt.endIndex, rawTarget: quotedAttempt.rawTarget };
	}
	if (quotedAttempt?.unclosedQuote) {
		const plainAttempt = scanParenDestination(value, destStart, false);
		if (plainAttempt && !plainAttempt.unclosedQuote) {
			return { endIndex: plainAttempt.endIndex, rawTarget: plainAttempt.rawTarget };
		}
	}
	return null;
};

const parseMarkdownLinkAt = (value: string, bracketIndex: number): ParsedMarkdownLink | null => {
	const closeBracket = findClosingBracket(value, bracketIndex);
	if (closeBracket === -1 || value[closeBracket + 1] !== '(') return null;

	let destStart = closeBracket + 2;
	while (destStart < value.length && (value[destStart] === ' ' || value[destStart] === '\t')) {
		destStart += 1;
	}
	if (destStart >= value.length) return null;

	const parsedDest =
		value[destStart] === '<'
			? parseAngleBracketLinkDestination(value, destStart)
			: parseParenLinkDestination(value, destStart);
	if (!parsedDest) return null;

	return {
		index: bracketIndex,
		endIndex: parsedDest.endIndex,
		label: value.slice(bracketIndex + 1, closeBracket),
		rawTarget: parsedDest.rawTarget,
	};
};

export const findFirstInlineLinkSpan = (value?: string): InlineLinkSpan | null => {
	if (!value) return null;
	for (let i = 0; i < value.length; i += 1) {
		const ch = value[i];
		if (ch === '\\') {
			i += 1;
			continue;
		}
		if (ch === '!' && value[i + 1] === '[') {
			if (value[i + 2] === '[') {
				const closeDouble = findClosingDoubleBracket(value, i + 3);
				if (closeDouble !== -1) {
					i = closeDouble + 1;
					continue;
				}
			}
			const embedSpan = parseMarkdownLinkAt(value, i + 1);
			if (embedSpan) {
				i = embedSpan.endIndex - 1;
				continue;
			}
			// Skip standalone `!` and `[` when not a closed embed.
			i += 1;
			continue;
		}
		if (ch !== '[') continue;

		if (value[i + 1] === '[') {
			const closeDouble = findClosingDoubleBracket(value, i + 2);
			if (closeDouble !== -1) {
				const linktext = value.slice(i + 2, closeDouble);
				const path = extractWikiLinkPath(linktext);
				if (path) {
					return {
						kind: 'wiki',
						index: i,
						endIndex: closeDouble + 2,
						linktext,
						path,
					};
				}
				i = closeDouble + 1;
				continue;
			}
		}

		const mdSpan = parseMarkdownLinkAt(value, i);
		if (mdSpan) {
			const path = extractMarkdownLinkPath(mdSpan.rawTarget);
			if (path !== null) {
				return { kind: 'markdown', ...mdSpan, path };
			}
			i = mdSpan.endIndex - 1;
		}
	}
	return null;
};

export const extractMarkdownLinkPath = (rawTarget: string): string | null => {
	let target = rawTarget.trim();
	if (!target) return null;
	const titleMatch = /^(.*?)\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$/.exec(target);
	if (titleMatch?.[1]) {
		target = titleMatch[1].trim();
	}
	if (target.startsWith('<') && target.endsWith('>') && target.length >= 2) {
		target = target
			.slice(1, -1)
			.trim()
			.replace(/\\([<>\\])/g, '$1');
	} else {
		target = target.replace(/\\([()\\])/g, '$1');
	}
	if (!target || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) {
		return null;
	}
	const hashIndex = target.indexOf('#');
	const rawPath = (hashIndex === -1 ? target : target.slice(0, hashIndex)).trim();
	if (!rawPath) return null;
	try {
		return decodeURIComponent(rawPath);
	} catch {
		return rawPath;
	}
};

export const extractFirstMarkdownOrWikiLinkPath = (value?: string): string | null =>
	findFirstInlineLinkSpan(value)?.path ?? null;

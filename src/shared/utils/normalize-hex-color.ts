const HEX_COLOR_PATTERN = /^#(?:[0-9A-F]{3}|[0-9A-F]{6})$/;

export const normalizeHexColor = (value?: string | null): string | null => {
	if (typeof value !== 'string') return null;
	const upper = value.trim().toUpperCase();
	if (!HEX_COLOR_PATTERN.test(upper)) return null;
	if (upper.length === 4) {
		return (
			'#' +
			upper
				.slice(1)
				.split('')
				.map((char) => char + char)
				.join('')
		);
	}
	return upper;
};

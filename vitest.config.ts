import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		alias: {
			obsidian: decodeURIComponent(
				new URL('./src/__test__/mocks/obsidian.ts', import.meta.url).pathname,
			),
		},
	},
	test: {
		environment: 'node',
		include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
	},
});

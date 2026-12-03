import { assert, test } from 'vitest';

const allSourceModules: Record<string, string> = import.meta.glob('../**/*.{ts,tsx}', {
	query: '?raw',
	import: 'default',
	eager: true,
});

const IMPORT_SPECIFIER_PATTERN =
	/\b(?:import|export)\s+(?:type\s+)?(?:[^;'"`]*?\s+from\s+)?['"]([^'"]+)['"]/g;

const FEATURE_ROOTS = new Set(['calendar', 'timeline', 'gantt', 'kanban', 'kanban-list']);

function resolveModulePath(importerPath: string, specifier: string): string {
	const baseParts = importerPath.split('/').slice(0, -1);
	for (const segment of specifier.split('/')) {
		if (segment === '.' || segment.length === 0) continue;
		if (segment === '..') {
			baseParts.pop();
			continue;
		}
		baseParts.push(segment);
	}
	return baseParts.join('/');
}

function buildImportGraph() {
	const filesByNoExt = new Map<string, string>();
	const nonTestSources: Array<[string, string]> = [];

	for (const [rawPath, source] of Object.entries(allSourceModules)) {
		const cleanPath = `src/${rawPath.replace(/^\.\.\//, '')}`;
		if (cleanPath.includes('/__test__/') || /\.test\.tsx?$/.test(cleanPath)) continue;
		nonTestSources.push([cleanPath, source]);
		filesByNoExt.set(cleanPath.replace(/\.tsx?$/, ''), cleanPath);
		if (/\/index\.tsx?$/.test(cleanPath)) {
			filesByNoExt.set(cleanPath.replace(/\/index\.tsx?$/, ''), cleanPath);
		}
	}

	const adjacency = new Map<string, string[]>();
	for (const [cleanPath, source] of nonTestSources) {
		const edges: string[] = [];
		for (const match of source.matchAll(IMPORT_SPECIFIER_PATTERN)) {
			const specifier = match[1];
			if (!specifier || !specifier.startsWith('.')) continue;
			const resolvedBase = resolveModulePath(cleanPath, specifier).replace(/\.tsx?$/, '');
			const target = filesByNoExt.get(resolvedBase);
			if (target) {
				edges.push(target);
			}
		}
		adjacency.set(cleanPath, edges);
	}

	return adjacency;
}

void test('source module graph is strictly acyclic with zero circular dependencies', () => {
	const adjacency = buildImportGraph();
	const state = new Map<string, 'visiting' | 'visited'>();
	const stack: string[] = [];
	const cycles: string[] = [];

	function dfs(node: string): void {
		state.set(node, 'visiting');
		stack.push(node);
		for (const neighbor of adjacency.get(node) ?? []) {
			const neighborState = state.get(neighbor);
			if (neighborState === 'visiting') {
				const startIndex = stack.indexOf(neighbor);
				cycles.push([...stack.slice(startIndex), neighbor].join(' -> '));
			} else if (!neighborState) {
				dfs(neighbor);
			}
		}
		stack.pop();
		state.set(node, 'visited');
	}

	for (const node of Array.from(adjacency.keys()).sort()) {
		if (!state.has(node)) {
			dfs(node);
		}
	}

	assert.deepEqual(cycles, [], `Circular dependencies detected:\n${cycles.join('\n')}`);
});

void test('feature modules never cross-import each other or root entrypoints and shared layer stays self-contained', () => {
	const adjacency = buildImportGraph();
	const violations: string[] = [];
	const rootModules = new Set(['main', 'plugin-context', 'commands', 'settings', 'settings-model']);

	for (const [importer, targets] of adjacency.entries()) {
		const importerRoot = importer.slice('src/'.length).split('/')[0] ?? '';
		for (const target of targets) {
			if (!target.startsWith('src/')) {
				violations.push(`${importer} -> ${target} (escapes src/)`);
				continue;
			}
			const targetRoot = (target.slice('src/'.length).split('/')[0] ?? '').replace(/\.tsx?$/, '');
			if (importerRoot === 'shared' && targetRoot !== 'shared') {
				violations.push(`${importer} -> ${target} (shared imports non-shared)`);
			}
			if (
				FEATURE_ROOTS.has(importerRoot) &&
				((FEATURE_ROOTS.has(targetRoot) && importerRoot !== targetRoot) ||
					rootModules.has(targetRoot))
			) {
				violations.push(`${importer} -> ${target} (forbidden feature/root import)`);
			}
		}
	}

	assert.deepEqual(violations, [], `Architecture boundary violations:\n${violations.join('\n')}`);
});

void test('calendar model service does not couple to Obsidian UI classes directly', () => {
	const modelServiceSource = allSourceModules['../calendar/services/model-service.ts'] ?? '';
	assert.include(modelServiceSource, 'export class FullNoteCalendar');
	assert.isFalse(
		/\bimport\s+(?:type\s+)?\{[^}]*\b(?:Notice|Modal|ItemView)\b[^}]*\}\s+from\s+['"]obsidian['"]/.test(
			modelServiceSource,
		),
	);
});

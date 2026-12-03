import { collectGanttBoardSchedules } from '../../services/collector-service.ts';
import { buildGanttYearView } from '../../services/model-service.ts';
import { assert, test } from 'vitest';

type MockFile = {
	path: string;
	basename: string;
	parent: { path: string } | null;
	stat: { mtime: number };
};

const createFile = (path: string, mtime = 0): MockFile => {
	const segments = path.split('/');
	const fileName = segments[segments.length - 1] ?? '';
	const basename = fileName.replace(/\.md$/i, '');
	const parentPath = segments.slice(0, -1).join('/');
	return {
		path,
		basename,
		parent: parentPath ? { path: parentPath } : null,
		stat: { mtime },
	};
};

const boardMarkdown = [
	'---',
	'kanban-plugin: board',
	'kanban-color: "#224466"',
	'---',
	'',
	'## Doing',
	'',
	'- [ ] [[cards/alpha-card]]',
	'- [ ] [[cards/no-date-card]]',
	'',
	'## Done',
	'',
	'- [ ] [[cards/beta-card]]',
].join('\n');

const createMockApp = (onLinkLookup?: (linkPath: string) => void) => {
	const files = {
		'boards/alpha.md': createFile('boards/alpha.md', 500),
		'cards/alpha-card.md': createFile('cards/alpha-card.md'),
		'cards/no-date-card.md': createFile('cards/no-date-card.md'),
		'cards/beta-card.md': createFile('cards/beta-card.md'),
		'calendar/alpha-event.md': createFile('calendar/alpha-event.md'),
		'calendar/beta-event.md': createFile('calendar/beta-event.md'),
	};

	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		'boards/alpha.md': {
			'kanban-plugin': 'board',
			'kanban-color': '#224466',
		},
		'cards/alpha-card.md': {
			timelinkEvent: '[[calendar/alpha-event.md]]',
		},
		'cards/no-date-card.md': {
			timelinkEvent: '[[calendar/missing-date.md]]',
		},
		'cards/beta-card.md': {
			timelinkEvent: '[[calendar/beta-event.md]]',
		},
		'calendar/alpha-event.md': {
			title: 'Alpha launch',
			date: '2026-01-15',
			endDate: '2026-02-10',
			allDay: true,
			color: '#AA5500',
		},
		'calendar/beta-event.md': {
			title: 'Beta carryover',
			date: '2025-12-28',
			endDate: '2026-01-03',
			allDay: true,
		},
	};

	const markdownByPath: Record<string, string> = {
		'boards/alpha.md': boardMarkdown,
	};

	const app = {
		vault: {
			getMarkdownFiles: () => [files['boards/alpha.md']],
			cachedRead: (file: MockFile) => Promise.resolve(markdownByPath[file.path] ?? ''),
			getAbstractFileByPath: (path: string) => files[path as keyof typeof files] ?? null,
		},
		metadataCache: {
			getFileCache: (file: MockFile) => ({ frontmatter: frontmatterByPath[file.path] }),
			getFirstLinkpathDest: (linkPath: string) => {
				onLinkLookup?.(linkPath);
				const normalized = linkPath.replace(/^\//, '');
				return (
					files[normalized as keyof typeof files] ??
					files[`${normalized}.md` as keyof typeof files] ??
					null
				);
			},
		},
	};

	return app;
};

void test('collectGanttBoardSchedules groups linked dated events by kanban board and hides undated items', async () => {
	const app = createMockApp();

	const boards = await collectGanttBoardSchedules({
		app,
		calendarFolderPath: 'calendar/',
		maxDepth: 5,
	});

	assert.strictEqual(boards.length, 1);
	assert.strictEqual(boards[0]?.path, 'boards/alpha.md');
	assert.strictEqual(boards[0]?.rows.length, 2);
	assert.deepEqual(boards[0]?.dependencyPaths, [
		'boards/alpha.md',
		'calendar/alpha-event.md',
		'calendar/beta-event.md',
		'cards/alpha-card.md',
		'cards/beta-card.md',
		'cards/no-date-card.md',
	]);
	assert.deepEqual(
		boards[0]?.rows.map((row) => ({
			title: row.title,
			startKey: row.startKey,
			endKey: row.endKey,
			color: row.color,
		})),
		[
			{
				title: 'Beta carryover',
				startKey: '2025-12-28',
				endKey: '2026-01-03',
				color: '#224466',
			},
			{
				title: 'Alpha launch',
				startKey: '2026-01-15',
				endKey: '2026-02-10',
				color: '#AA5500',
			},
		],
	);
});

void test('collectGanttBoardSchedules resolves each linked card once per collection', async () => {
	const linkLookups: string[] = [];
	const app = createMockApp((linkPath) => linkLookups.push(linkPath));

	await collectGanttBoardSchedules({
		app,
		calendarFolderPath: 'calendar',
		maxDepth: 5,
	});

	const cardLookups = linkLookups.filter((path) => path.startsWith('cards/'));
	assert.deepEqual(cardLookups, ['cards/alpha-card', 'cards/no-date-card', 'cards/beta-card']);
	assert.strictEqual(linkLookups.length, 6);
});

void test('buildGanttYearView clamps event ranges to selected year, drops empty boards, and exposes today index', () => {
	const yearView = buildGanttYearView(
		[
			{
				path: 'boards/alpha.md',
				basename: 'alpha',
				kanbanColor: '#224466',
				dependencyPaths: [],
				rows: [
					{
						id: 'beta',
						title: 'Beta carryover',
						startKey: '2025-12-28',
						endKey: '2026-01-03',
						color: '#224466',
					},
					{
						id: 'alpha',
						title: 'Alpha launch',
						startKey: '2026-01-15',
						endKey: '2026-02-10',
						color: '#AA5500',
					},
				],
			},
			{
				path: 'boards/empty.md',
				basename: 'empty',
				kanbanColor: '#999999',
				dependencyPaths: [],
				rows: [
					{
						id: 'outside',
						title: 'Outside only',
						startKey: '2027-01-10',
						endKey: '2027-01-20',
						color: '#999999',
					},
				],
			},
		],
		2026,
		new Date(2026, 1, 3, 9, 0, 0),
	);

	assert.strictEqual(yearView.year, 2026);
	assert.strictEqual(yearView.totalDays, 365);
	assert.strictEqual(yearView.dayCells.length, 365);
	assert.strictEqual(yearView.todayDayIndex, 33);
	assert.deepEqual(
		yearView.dayCells.slice(0, 5).map((cell) => cell.label),
		['1', '2', '3', '4', '5'],
	);
	assert.strictEqual(yearView.dayCells[31]?.label, '1');
	assert.strictEqual(yearView.rows.length, 2);
	assert.strictEqual(yearView.rows[0]?.boardLabel?.basename, 'alpha');
	assert.strictEqual(yearView.rows[1]?.boardLabel, null);
	assert.deepEqual(
		yearView.rows.map((row) => ({
			title: row.title,
			startDayIndex: row.startDayIndex,
			spanDays: row.spanDays,
		})),
		[
			{
				title: 'Beta carryover',
				startDayIndex: 0,
				spanDays: 3,
			},
			{
				title: 'Alpha launch',
				startDayIndex: 14,
				spanDays: 27,
			},
		],
	);
	assert.deepEqual(
		yearView.months.map((month) => month.dayCount),
		[31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31],
	);
});

void test('buildGanttYearView uses leap-year day counts', () => {
	const yearView = buildGanttYearView(
		[
			{
				path: 'boards/alpha.md',
				basename: 'alpha',
				kanbanColor: '#224466',
				dependencyPaths: [],
				rows: [
					{
						id: 'leap',
						title: 'Leap window',
						startKey: '2028-02-28',
						endKey: '2028-03-01',
						color: '#224466',
					},
				],
			},
		],
		2028,
		new Date(2027, 1, 3, 9, 0, 0),
	);

	assert.strictEqual(yearView.totalDays, 366);
	assert.strictEqual(yearView.dayCells.length, 366);
	assert.strictEqual(yearView.todayDayIndex, null);
	assert.strictEqual(yearView.months[1]?.dayCount, 29);
	assert.strictEqual(yearView.rows[0]?.spanDays, 3);
});

void test('collectGanttBoardSchedules sorts boards deterministically and skips unreadable boards', async () => {
	const files = [
		createFile('boards/zeta.md'),
		createFile('boards/unreadable.md'),
		createFile('boards/alpha.md'),
	];
	const fileMap = new Map(files.map((file) => [file.path, file]));
	const app = {
		vault: {
			getMarkdownFiles: () => files,
			getAbstractFileByPath: (path: string) => fileMap.get(path) ?? null,
			cachedRead: (file: MockFile) => {
				if (file.path === 'boards/unreadable.md') {
					return Promise.reject(new Error('disk error'));
				}
				return Promise.resolve('---\nkanban-plugin: board\n---\n\n## Todo\n');
			},
		},
		metadataCache: {
			getFileCache: (file: MockFile) =>
				file.path === 'boards/unreadable.md' ? { frontmatter: { 'kanban-plugin': 'board' } } : null,
			getFirstLinkpathDest: () => null,
		},
	};

	const originalWarn = console.warn;
	console.warn = () => undefined;
	try {
		const schedules = await collectGanttBoardSchedules({
			app,
			calendarFolderPath: 'calendar',
			maxDepth: 5,
		});
		assert.deepEqual(
			schedules.map((board) => board.path),
			['boards/alpha.md', 'boards/unreadable.md', 'boards/zeta.md'],
		);
		assert.deepEqual(schedules[1]?.rows, []);
	} finally {
		console.warn = originalWarn;
	}
});

void test('collectGanttBoardSchedules ignores kanban settings markers inside fenced code blocks', async () => {
	const boardWithFencedSettings = [
		'---',
		'kanban-plugin: board',
		'---',
		'',
		'## Notes',
		'',
		'~~~~markdown',
		'%% kanban:settings',
		'```',
		'{"show-add-list":false}',
		'```',
		'%%',
		'~~~~',
		'',
		'## Scheduled',
		'',
		'- [ ] [[cards/alpha-card]]',
	].join('\n');
	const boardFile = createFile('boards/fenced.md');
	const cardFile = createFile('cards/alpha-card.md');
	const eventFile = createFile('calendar/alpha-event.md');
	const filesByPath = {
		[boardFile.path]: boardFile,
		[cardFile.path]: cardFile,
		[eventFile.path]: eventFile,
	};
	const frontmatterByPath: Record<string, Record<string, unknown>> = {
		[boardFile.path]: { 'kanban-plugin': 'board' },
		[cardFile.path]: { timelinkEvent: '[[calendar/alpha-event.md]]' },
		[eventFile.path]: {
			title: 'Fenced survivor',
			date: '2026-03-10',
			endDate: '2026-03-12',
			allDay: true,
		},
	};
	const app = {
		vault: {
			getMarkdownFiles: () => [boardFile],
			getAbstractFileByPath: (path: string) =>
				filesByPath[path as keyof typeof filesByPath] ?? null,
			cachedRead: () => Promise.resolve(boardWithFencedSettings),
		},
		metadataCache: {
			getFileCache: (file: MockFile) => ({ frontmatter: frontmatterByPath[file.path] }),
			getFirstLinkpathDest: (linkPath: string) =>
				filesByPath[linkPath as keyof typeof filesByPath] ??
				filesByPath[`${linkPath}.md` as keyof typeof filesByPath] ??
				null,
		},
	};

	const schedules = await collectGanttBoardSchedules({
		app,
		calendarFolderPath: 'calendar',
		maxDepth: 5,
	});

	assert.strictEqual(schedules.length, 1);
	assert.deepEqual(
		schedules[0]?.rows.map((row) => row.title),
		['Fenced survivor'],
	);
});

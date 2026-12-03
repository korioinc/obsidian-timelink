import { KANBAN_ICON } from '../constants.ts';
import { KanbanWorkspaceManager } from '../services/board-workspace.ts';
import { KanbanView } from '../view.tsx';
import { syncHeaderButtons } from '../view/header-actions.ts';
import { type App, Menu, type MenuItem, TFile, TFolder, WorkspaceLeaf } from 'obsidian';
import { assert, test, vi } from 'vitest';

type RecordedMenuItem = {
	title: string;
	icon: string | null;
	checked?: boolean | null;
};

const createRecordingMenuItem = (record: RecordedMenuItem): MenuItem => {
	const item = {
		setTitle(title: string | DocumentFragment) {
			record.title = typeof title === 'string' ? title : '';
			return item;
		},
		setIcon(icon: string | null) {
			record.icon = icon;
			return item;
		},
		setChecked(checked: boolean | null) {
			record.checked = checked;
			return item;
		},
		onClick(_callback: (evt: MouseEvent | KeyboardEvent) => unknown) {
			return item;
		},
	};
	return item as unknown as MenuItem;
};

const createRecordingMenu = () => {
	const items: RecordedMenuItem[] = [];
	const menu = {
		addItem(cb: (item: MenuItem) => unknown) {
			const record: RecordedMenuItem = { title: '', icon: null };
			items.push(record);
			cb(createRecordingMenuItem(record));
			return menu;
		},
		addSeparator() {
			return menu;
		},
		showAtMouseEvent() {
			return menu;
		},
	};
	return { menu: menu as unknown as Menu, items };
};

const createActionEl = (): HTMLElement =>
	({
		parentElement: null,
		setAttribute: () => undefined,
		remove: () => undefined,
		querySelector: () => null,
		appendChild: () => undefined,
		ownerDocument: {
			createElement: () => ({
				className: '',
				setCssProps: () => undefined,
			}),
		},
		classList: {
			add: () => undefined,
			remove: () => undefined,
		},
	}) as unknown as HTMLElement;

void test('KANBAN_ICON uses supported lucide-square-kanban icon', () => {
	assert.strictEqual(KANBAN_ICON, 'lucide-square-kanban');
	assert.notStrictEqual(KANBAN_ICON, 'lucide-trello');
});

void test('KanbanView.getIcon returns KANBAN_ICON', () => {
	const view = new KanbanView(new WorkspaceLeaf(), { app: {} as App });
	assert.strictEqual(view.getIcon(), KANBAN_ICON);
});

void test('KanbanWorkspaceManager uses KANBAN_ICON in file-menu and editor-menu items', () => {
	const workspaceHandlers = new Map<string, (...args: unknown[]) => void>();
	const boardFile = new TFile();
	boardFile.path = 'Boards/Sprint.md';
	boardFile.basename = 'Sprint';
	boardFile.extension = 'md';

	const folder = new TFolder();
	folder.path = 'Boards';
	folder.name = 'Boards';

	const app = {
		vault: {},
		metadataCache: {
			getFileCache: (file: TFile) =>
				file.path === boardFile.path ? { frontmatter: { 'kanban-plugin': 'board' } } : null,
		},
		workspace: {
			on: (event: string, callback: (...args: unknown[]) => void) => {
				workspaceHandlers.set(event, callback);
				return { event };
			},
			onLayoutReady: () => undefined,
		},
	} as unknown as App;

	const manager = new KanbanWorkspaceManager({
		app,
		isKanbanEnabled: () => true,
		register: () => undefined,
		registerView: () => undefined,
		registerEvent: () => undefined,
	});

	try {
		manager.registerWorkspaceHooks();

		const fileMenuHandler = workspaceHandlers.get('file-menu');
		const editorMenuHandler = workspaceHandlers.get('editor-menu');
		assert.isDefined(fileMenuHandler);
		assert.isDefined(editorMenuHandler);

		const folderMenu = createRecordingMenu();
		fileMenuHandler(folderMenu.menu, folder);
		assert.deepEqual(folderMenu.items, [{ title: 'Create kanban board', icon: KANBAN_ICON }]);

		const fileMenu = createRecordingMenu();
		fileMenuHandler(fileMenu.menu, boardFile);
		assert.deepEqual(fileMenu.items, [{ title: 'Open as kanban board', icon: KANBAN_ICON }]);

		const editorMenu = createRecordingMenu();
		editorMenuHandler(editorMenu.menu, {}, { file: boardFile });
		assert.deepEqual(editorMenu.items, [{ title: 'Open as kanban board', icon: KANBAN_ICON }]);
	} finally {
		manager.dispose();
	}
});

void test('syncHeaderButtons uses KANBAN_ICON for the View as board menu item', () => {
	const actions = new Map<string, (evt: MouseEvent) => void>();
	const recordedItems: RecordedMenuItem[] = [];
	const addItemSpy = vi.spyOn(Menu.prototype, 'addItem').mockImplementation(function (
		this: Menu,
		cb: (item: MenuItem) => unknown,
	) {
		const record: RecordedMenuItem = { title: '', icon: null };
		recordedItems.push(record);
		cb(createRecordingMenuItem(record));
		return this;
	});

	try {
		syncHeaderButtons({
			containerEl: { querySelector: () => null } as unknown as HTMLElement,
			actionButtons: {},
			settings: undefined,
			boardColor: undefined,
			isAddLaneFormOpen: false,
			addAction: (_icon, title, callback) => {
				actions.set(title, callback);
				return createActionEl();
			},
			onOpenBoardSettings: () => undefined,
			onOpenMarkdown: () => undefined,
			onOpenAddLaneForm: () => undefined,
			onCloseAddLaneForm: () => undefined,
			getViewMode: () => 'board',
			onSetView: () => undefined,
		});

		const openBoardViewMenu = actions.get('Board view');
		assert.isDefined(openBoardViewMenu);
		openBoardViewMenu({} as MouseEvent);

		const viewAsBoardItem = recordedItems.find((item) => item.title === 'View as board');
		assert.deepEqual(viewAsBoardItem, {
			title: 'View as board',
			icon: KANBAN_ICON,
			checked: true,
		});
	} finally {
		addItemSpy.mockRestore();
	}
});

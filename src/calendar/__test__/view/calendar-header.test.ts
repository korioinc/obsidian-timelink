import { CalendarHeader } from '../../_components/calendar-header.tsx';
import { assert, test } from 'vitest';

type ElementVNode = {
	type: unknown;
	props: {
		className?: string;
		'aria-pressed'?: boolean;
		children?: unknown;
	};
};

const getClassTokens = (className: string | undefined): string[] =>
	(className ?? '').trim().split(/\s+/).filter(Boolean);

const getChildrenArray = (children: unknown): ElementVNode[] =>
	Array.isArray(children) ? (children as ElementVNode[]) : [];

void test('CalendarHeader renders separated view-mode buttons with gap-2 and rounded-md', () => {
	const root = CalendarHeader({
		title: '12 / 2026',
		onPrev: () => undefined,
		onNext: () => undefined,
		onToday: () => undefined,
		viewMode: 'month',
		onViewChange: () => undefined,
	}) as unknown as ElementVNode;

	const headerChildren = getChildrenArray(root.props.children);
	const viewSwitcher = headerChildren[2];
	assert.isDefined(viewSwitcher);

	const switcherClasses = getClassTokens(viewSwitcher.props.className);
	assert.include(switcherClasses, 'flex');
	assert.include(switcherClasses, 'gap-2');
	assert.notInclude(switcherClasses, 'isolate');

	const buttons = getChildrenArray(viewSwitcher.props.children);
	assert.strictEqual(buttons.length, 4);
	assert.deepEqual(
		buttons.map((button) => String(button.props.children)),
		['Month', 'Week', 'Day', 'List'],
	);

	for (const button of buttons) {
		assert.strictEqual(button.type, 'button');
		const classes = getClassTokens(button.props.className);
		assert.include(classes, 'rounded-md');
		assert.notInclude(classes, 'rounded-none');
		assert.notInclude(classes, '-ml-px');
	}
});

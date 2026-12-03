import { toEventFromFrontmatter } from '../../event/note-calendar-utils.ts';
import { assert, test } from 'vitest';

void test('toEventFromFrontmatter returns defaults without mutating source frontmatter', () => {
	const frontmatter = {
		date: '2026-03-02',
	};

	const event = toEventFromFrontmatter(frontmatter, 'Sample');

	assert.strictEqual(event.title, 'Sample');
	assert.strictEqual(event.allDay, false);
	assert.strictEqual('title' in frontmatter, false);
	assert.strictEqual('allDay' in frontmatter, false);
});

void test('toEventFromFrontmatter normalizes valid hex colors and rejects invalid colors', () => {
	assert.strictEqual(
		toEventFromFrontmatter({ date: '2026-03-02', color: '#abc' }, 'Short').color,
		'#AABBCC',
	);
	assert.strictEqual(
		toEventFromFrontmatter({ date: '2026-03-02', color: 'javascript:alert(1)' }, 'Unsafe').color,
		undefined,
	);
	assert.strictEqual(
		toEventFromFrontmatter({ date: '2026-03-02', color: 'red' }, 'Named').color,
		undefined,
	);
});

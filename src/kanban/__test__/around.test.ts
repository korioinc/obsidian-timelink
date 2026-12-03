import { around, invokeAround } from '../utils/around.ts';
import { assert, test } from 'vitest';

void test('around supports out-of-order uninstall without breaking remaining wrappers', () => {
	const calls: string[] = [];
	const target = {
		run(value: string) {
			calls.push(`base:${value}`);
			return `base:${value}`;
		},
	};

	const uninstallFirst = around(target, {
		run: (next) =>
			function (this: typeof target, value: string) {
				calls.push('first:before');
				return `first(${String(invokeAround(next, this, [value]))})`;
			},
	});
	const uninstallSecond = around(target, {
		run: (next) =>
			function (this: typeof target, value: string) {
				calls.push('second:before');
				return `second(${String(invokeAround(next, this, [value]))})`;
			},
	});

	assert.strictEqual(target.run('x'), 'second(first(base:x))');
	uninstallFirst();
	calls.length = 0;
	assert.strictEqual(target.run('y'), 'second(base:y)');
	assert.deepEqual(calls, ['second:before', 'base:y']);

	uninstallSecond();
	assert.strictEqual(target.run('z'), 'base:z');
});

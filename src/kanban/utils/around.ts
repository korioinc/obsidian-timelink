type AnyFn = (...args: never[]) => unknown;

type AroundSpec<T extends object> = {
	[K in keyof T]?: (next: AnyFn) => AnyFn;
};

type UninstallRecord = {
	restore: () => void;
};

export function around<T extends object>(obj: T, spec: AroundSpec<T>): () => void {
	const records: UninstallRecord[] = [];
	const target = obj as Record<keyof T, unknown>;

	for (const key of Object.keys(spec) as Array<keyof T>) {
		const current = target[key];
		if (typeof current !== 'function') continue;
		const next = current as AnyFn;
		const wrapped = spec[key]?.(next);
		if (!wrapped) continue;

		let active = true;
		const shell = function (this: unknown, ...args: unknown[]): unknown {
			if (!active) {
				return Reflect.apply(next, this, args);
			}
			return Reflect.apply(wrapped, this, args);
		};
		target[key] = shell;
		records.push({
			restore: () => {
				active = false;
				if (target[key] === shell) {
					target[key] = next;
				}
			},
		});
	}

	return () => {
		for (const record of records) {
			record.restore();
		}
	};
}

export const invokeAround = (fn: AnyFn, thisArg: unknown, args: unknown[] = []): unknown =>
	Reflect.apply(fn, thisArg, args);

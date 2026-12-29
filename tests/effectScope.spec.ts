import { expect, test } from 'vitest';
import { effect, effectScope, endBatch, signal, startBatch } from '../src';

test('scope dispose runs child effect cleanup', () => {
	const log: string[] = [];
	const dispose = effectScope(() => {
		effect(() => {
			return () => log.push('inner:cleanup');
		});
	});
	dispose();
	expect(log).toEqual(['inner:cleanup']);
});

test('scope dispose: sibling effects clean up in reverse creation (LIFO)', () => {
	const log: string[] = [];
	const dispose = effectScope(() => {
		effect(() => {
			return () => log.push('e1:cleanup');
		});
		effect(() => {
			return () => log.push('e2:cleanup');
		});
		effect(() => {
			return () => log.push('e3:cleanup');
		});
	});
	dispose();
	expect(log).toEqual(['e3:cleanup', 'e2:cleanup', 'e1:cleanup']);
});

test('scope dispose: nested effect cleanup runs depth-first reverse', () => {
	const log: string[] = [];
	const dispose = effectScope(() => {
		effect(() => {
			effect(() => {
				return () => log.push('grandchild:cleanup');
			});
			return () => log.push('child:cleanup');
		});
	});
	dispose();
	expect(log).toEqual(['grandchild:cleanup', 'child:cleanup']);
});

test('scope as intermediate parent: cleanup order respects nesting', () => {
	// When effectScope is used as an intermediate scope inside an outer
	// effect, the outer's re-run must still dispose the scope (and its
	// effects) before running the outer's own cleanup.
	const a = signal(0);
	const log: string[] = [];

	effect(() => {
		a();
		log.push('outer:run');
		effectScope(() => {
			effect(() => {
				log.push('inner:run');
				return () => log.push('inner:cleanup');
			});
		});
		return () => log.push('outer:cleanup');
	});
	log.length = 0;

	a(1);
	expect(log).toEqual([
		'inner:cleanup',
		'outer:cleanup',
		'outer:run',
		'inner:run',
	]);
});

test('outer effect runs before an inner effect inside a scope', () => {
	const show = signal(true);
	const value = signal(0);
	const log: string[] = [];

	effect(() => {
		log.push('outer:run');
		if (show()) {
			effectScope(() => {
				effect(() => {
					value();
					log.push('inner:run');
				});
			});
		}
	});
	log.length = 0;

	// The outer effect removes the inner one, so the inner one must not run again
	startBatch();
	value(1);
	show(false);
	endBatch();
	expect(log).toEqual(['outer:run']);
});

test('effects run from the outside in through nested scopes, each once', () => {
	const a = signal(0);
	const b = signal(0);
	const c = signal(0);
	const log: string[] = [];

	const dispose = effect(() => {
		a();
		log.push('outer:run');
		effectScope(() => {
			effectScope(() => {
				effect(() => {
					b();
					log.push('middle:run');
					effectScope(() => {
						effect(() => {
							c();
							log.push('inner:run');
						});
					});
				});
			});
		});
	});
	const write = (value: number) => {
		log.length = 0;
		startBatch();
		c(value);
		b(value);
		a(value);
		endBatch();
	};

	write(1);
	expect(log).toEqual(['outer:run', 'middle:run', 'inner:run']);

	// Only the changed effect runs, not the effects around it
	log.length = 0;
	c(2);
	expect(log).toEqual(['inner:run']);

	dispose();
	write(3);
	expect(log).toEqual([]);
});

test('running effect does not re-run itself by notifying an effect inside a scope', () => {
	const count = signal(0);
	const label = signal('');
	let outerRuns = 0;
	let innerRuns = 0;

	effect(() => {
		if (++outerRuns > 10) {
			return;
		}
		const next = count() + 1;
		effectScope(() => {
			effect(() => {
				label();
				innerRuns++;
			});
		});
		label('n' + next);
		count(next);
	});
	expect(outerRuns).toBe(1);
	expect(innerRuns).toBe(2);
});

test('running effect is not re-run through an effect between it and the scope', () => {
	const count = signal(0);
	const label = signal('');
	let outerRuns = 0;
	let innerRuns = 0;

	effect(() => {
		if (++outerRuns > 10) {
			return;
		}
		const next = count() + 1;
		effect(() => {
			effectScope(() => {
				effect(() => {
					label();
					innerRuns++;
				});
			});
		});
		label('n' + next);
		count(next);
	});
	expect(outerRuns).toBe(1);
	expect(innerRuns).toBe(2);
});

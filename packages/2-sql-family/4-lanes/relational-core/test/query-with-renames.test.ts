import { AsyncIterableResult, type RowSource } from '@internal/framework-components/runtime';
import { describe, expect, it, vi } from 'vitest';
import {
  columnRenamesOf,
  isOwnQuery,
  markOwnQuery,
  tryQueryWithRenames,
} from '../src/query-with-renames';
import type { RuntimeScope, SqlOrmPlan } from '../src/runtime-scope';

const plan = {} as SqlOrmPlan<{ user_id: number }>;
const renames = { user_id: 'userId' };

function handle() {
  const rows = new AsyncIterableResult<never>({} as RowSource<never>);
  const query = vi.fn(() => rows) as RuntimeScope['query'];
  markOwnQuery(query);
  const own: RuntimeScope = { query, execute: async () => ({ affectedRows: 0 }) };
  return { own, rows };
}

/** A proxy that hands out one wrapper for each object and function, as a tracing tool may. */
function remembering(own: RuntimeScope): RuntimeScope {
  const wrappers = new Map<unknown, object>();
  const wrap = <T>(value: T): T => {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
    const wrapper =
      wrappers.get(value) ??
      new Proxy(value, { get: (target, key) => wrap(Reflect.get(target, key)) });
    wrappers.set(value, wrapper);
    return wrapper as T;
  };
  return wrap(own);
}

describe('tryQueryWithRenames()', () => {
  it('sends the renames in the options of a query that nothing replaced, and returns its rows', () => {
    const { own, rows } = handle();

    expect(tryQueryWithRenames(own, plan, renames)).toBe(rows);
    const [sent, options] = vi.mocked(own.query).mock.calls[0] ?? [];
    expect(sent).toBe(plan);
    expect(columnRenamesOf(options)).toBe(renames);
  });

  it.each<[string, (own: RuntimeScope) => RuntimeScope]>([
    ['another query in its place', (own) => ({ ...own, query: vi.fn() as RuntimeScope['query'] })],
    ['a proxy of its query', (own) => ({ ...own, query: new Proxy(own.query, {}) })],
    ['a proxy that wraps every function, and always in the same one', remembering],
  ])('sends nothing on a queryable with %s', (_what, change) => {
    const { own } = handle();
    const target = change(own);

    expect(isOwnQuery(target.query)).toBe(false);
    expect(tryQueryWithRenames(target, plan, renames)).toBeUndefined();
    expect(own.query).not.toHaveBeenCalled();
  });
});

describe('columnRenamesOf()', () => {
  it('finds none in the options of any other query', () => {
    expect(columnRenamesOf(undefined)).toBeUndefined();
    expect(columnRenamesOf({ scope: 'runtime' })).toBeUndefined();
  });
});

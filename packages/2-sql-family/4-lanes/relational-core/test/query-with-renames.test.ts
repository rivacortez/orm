import { AsyncIterableResult, type RowSource } from '@internal/framework-components/runtime';
import { describe, expect, it, vi } from 'vitest';
import {
  columnRenamesOf,
  hasOriginalQuery,
  originalQuery,
  tryQueryWithRenames,
} from '../src/query-with-renames';
import type { RuntimeScope, SqlOrmPlan } from '../src/runtime-scope';

const plan = {} as SqlOrmPlan<{ user_id: number }>;
const renames = { user_id: 'userId' };

function handle() {
  const rows = new AsyncIterableResult<never>({} as RowSource<never>);
  const query = vi.fn(() => rows) as RuntimeScope['query'];
  const scope: RuntimeScope = { query, execute: async () => ({ affectedRows: 0 }) };
  return { scope, own: { ...scope, [originalQuery]: query }, rows };
}

describe('tryQueryWithRenames()', () => {
  it('sends the renames in the options of a query that nothing replaced, and returns its rows', () => {
    const { own, rows } = handle();

    expect(tryQueryWithRenames(own, plan, renames)).toBe(rows);
    const [sent, options] = vi.mocked(own.query).mock.calls[0] ?? [];
    expect(sent).toBe(plan);
    expect(columnRenamesOf(options)).toBe(renames);
  });

  it('sends nothing on a queryable without a query of its own, or with another one in its place', () => {
    const { scope, own } = handle();
    const replaced = { ...own, query: vi.fn() as RuntimeScope['query'] };

    for (const target of [scope, replaced]) {
      expect(hasOriginalQuery(target)).toBe(false);
      expect(tryQueryWithRenames(target, plan, renames)).toBeUndefined();
      expect(target.query).not.toHaveBeenCalled();
    }
  });
});

describe('columnRenamesOf()', () => {
  it('finds none in the options of any other query', () => {
    expect(columnRenamesOf(undefined)).toBeUndefined();
    expect(columnRenamesOf({ scope: 'runtime' })).toBeUndefined();
  });
});

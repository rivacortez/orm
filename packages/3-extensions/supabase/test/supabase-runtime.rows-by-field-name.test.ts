import {
  type ColumnRenames,
  tryQueryWithRenames,
} from '@internal/sql-relational-core/family-wiring';
import type { RuntimeScope } from '@internal/sql-relational-core/types';
import { startActivityOn, withTransaction } from '@internal/sql-runtime';
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseRoleScope } from '../src/runtime/supabase-runtime';
import { createRecordingDriver, createTestSetup, stubPlan } from './supabase-runtime-fixtures';

const renames: ColumnRenames = { id: 'key' };

function asRole(): SupabaseRoleScope {
  const driver = createRecordingDriver();
  driver.connection.query = vi.fn(async function* () {
    yield { id: 1 };
  });
  return createTestSetup({ driver }).runtime.forRole({ role: 'authenticated' });
}

/** What a client such as the ORM gets on `scope`: rows that the runtime renamed, or `undefined`, and it renames them itself. */
async function readIn(scope: RuntimeScope): Promise<unknown> {
  const handle = await startActivityOn(scope, {
    kind: 'test-call',
    contentHash: async () => 'hash',
  });
  const rows = await tryQueryWithRenames(handle, stubPlan(), renames);
  await handle.end({ outcome: 'succeeded' });
  return rows;
}

describe('the rows of a role', () => {
  it('are not renamed by the runtime for a call directly on the role, which goes through the route of this package', async () => {
    expect(await readIn(asRole())).toBeUndefined();
  });

  it('are renamed by the runtime on a connection of the role and in its transaction', async () => {
    const role = asRole();
    const connection = await role.connection();

    const read = [await readIn(connection), await withTransaction(role, (tx) => readIn(tx))];
    await connection.release();

    expect(read).toEqual([[{ key: 1 }], [{ key: 1 }]]);
  });
});

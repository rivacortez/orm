import type {
  AsyncIterableResult,
  RuntimeExecuteOptions,
} from '@internal/framework-components/runtime';
import { blindCast } from '@internal/utils/casts';
import type { RuntimeScope, SqlOrmPlan } from './runtime-scope';

/** The key that each column gets in the rows, by the alias of the column. A column that is missing here is left out of the rows. */
export type ColumnRenames = Readonly<Record<string, string>>;

/** The options of a query whose columns are renamed. The runtime passes them on to where the rows are decoded. The published type of the options does not show them. */
interface RenamedQueryOptions extends RuntimeExecuteOptions {
  readonly columnRenames: ColumnRenames;
}

function hasColumnRenames(options: RuntimeExecuteOptions): options is RenamedQueryOptions {
  return 'columnRenames' in options;
}

export function columnRenamesOf(
  options: RuntimeExecuteOptions | undefined,
): ColumnRenames | undefined {
  return options !== undefined && hasColumnRenames(options) ? options.columnRenames : undefined;
}

/** Holds the `query` function that the runtime gave an activity handle. {@link tryQueryWithRenames} compares it with the handle's `query`, to see whether something replaced it. It refers to the function that exists anyway: another object for each handle could keep the memory of the whole call in use for longer. */
export const originalQuery = Symbol('originalQuery');

export interface OriginalQueryTarget {
  readonly [originalQuery]: RuntimeScope['query'];
}

/** Whether `target` is a handle that the runtime made and whose `query` nothing wraps. */
export function hasOriginalQuery(
  target: RuntimeScope,
): target is RuntimeScope & OriginalQueryTarget {
  return originalQuery in target && target[originalQuery] === target.query;
}

/**
 * Runs `plan` on `target` and gives its rows, each column under the key that `renames` has for its alias. Columns that `renames` lacks are left out.
 *
 * Gives `undefined`, and sends nothing, when code other than the runtime's own could see the rows: `target` isn't a handle that the runtime made, its `query` was replaced, or a subclass of the runtime sends queries in its own way. Such code expects rows by column, may keep them, and may drop an option that it doesn't know. The caller then has to use `query()` and rename the columns itself.
 */
export function tryQueryWithRenames(
  target: RuntimeScope,
  plan: SqlOrmPlan<unknown>,
  renames: ColumnRenames,
): AsyncIterableResult<Record<string, unknown>> | undefined {
  if (!hasOriginalQuery(target)) return undefined;
  const options: RenamedQueryOptions = { columnRenames: renames };
  return target.query<Record<string, unknown>>(
    blindCast<
      SqlOrmPlan<Record<string, unknown>>,
      'the row type of the plan has the columns, and these rows have other keys'
    >(plan),
    options,
  );
}

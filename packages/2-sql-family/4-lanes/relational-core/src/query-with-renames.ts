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

type Query = RuntimeScope['query'];

function returnGiven(given: object): object {
  return given;
}

const Given = blindCast<
  new (
    query: Query,
  ) => object,
  'a function that returns an object can be a base class, and `this` is then that object'
>(returnGiven);

/** Adds a private member to a function that exists, because `super()` returns that function. Only this class can add or see the member, so neither a function that wraps the marked one nor a `Proxy` of it has it. */
class OwnQueryMark extends Given {
  readonly #mark = true;

  static isOn(query: Query): boolean {
    return #mark in query;
  }
}

/** Marks `query` as a function that the runtime itself made. That doesn't yet mean that nobody else sees its rows: a subclass may have overridden what the function calls. The runtime checks that, too, before it marks the `query` of a handle. */
export function markOwnQuery(query: Query): void {
  new OwnQueryMark(query);
}

/** Whether {@link markOwnQuery} marked this very function. */
export function isOwnQuery(query: Query): boolean {
  return OwnQueryMark.isOn(query);
}

/**
 * Runs `plan` on `target` and gives its rows, each column under the key that `renames` has for its alias. Columns that `renames` lacks are left out.
 *
 * Gives `undefined`, and sends nothing, when code other than the runtime's own could see the decoded rows: `target` isn't a handle that the runtime made, its `query` was replaced or wrapped, or a subclass of the runtime sends queries in its own way. Such code expects rows by column, may keep them, and may drop an option that it doesn't know. The caller then has to use `query()` and rename the columns itself.
 */
export function tryQueryWithRenames(
  target: RuntimeScope,
  plan: SqlOrmPlan<unknown>,
  renames: ColumnRenames,
): AsyncIterableResult<Record<string, unknown>> | undefined {
  if (!isOwnQuery(target.query)) return undefined;
  const options: RenamedQueryOptions = { columnRenames: renames };
  return target.query<Record<string, unknown>>(
    blindCast<
      SqlOrmPlan<Record<string, unknown>>,
      'the row type of the plan has the columns, and these rows have other keys'
    >(plan),
    options,
  );
}

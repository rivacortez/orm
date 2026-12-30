import type { ProjectionItem } from '@internal/sql-relational-core/ast';

/** The property under which the relational core caches the text of a list of columns. It has to be the same as `columnsSqlCache` in `ast/types.ts` there, whose comment says what has to stay compatible between versions. */
const columnsSqlCache = Symbol.for('@prisma/columns-sql-cache');

/** What `render` returns. For a list made by `withColumnsCache`, it is called once for each purpose, because such a list has only plain columns and its text depends on nothing else. For any other list, it is called each time. */
export function cachedColumnsSql(
  columns: ReadonlyArray<ProjectionItem>,
  purpose: 'postgres select' | 'postgres returning',
  render: () => string,
): string {
  const cache: unknown = Reflect.get(columns, columnsSqlCache);
  if (!(cache instanceof Map)) return render();
  const cached: unknown = cache.get(purpose);
  if (typeof cached === 'string') return cached;
  const text = render();
  cache.set(purpose, text);
  return text;
}

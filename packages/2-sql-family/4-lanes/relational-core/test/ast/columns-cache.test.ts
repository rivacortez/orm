import { describe, expect, it } from 'vitest';
import {
  BinaryExpr,
  ColumnRef,
  hasColumnsCache,
  ParamRef,
  ProjectionItem,
  SelectAst,
  TableSource,
  withColumnsCache,
} from '../../src/ast/types';
import { collectOrderedParamRefs } from '../../src/ast/util';

const column = (name: string) => ProjectionItem.of(name, ColumnRef.of('users', name));
const names = (columns: ReadonlyArray<ProjectionItem>) =>
  columns.map(({ alias }) => alias).join(', ');

describe('a list with a columns cache', () => {
  it('stays the same list in every query that selects it', () => {
    const columns = withColumnsCache([column('id')]);
    const select = SelectAst.from(TableSource.named('users'))
      .withProjection(columns)
      .withWhere(new BinaryExpr('eq', ColumnRef.of('users', 'id'), ParamRef.of(1)))
      .withLimit(1);

    expect(select.projection).toBe(columns);
    expect(collectOrderedParamRefs(select)).toEqual([ParamRef.of(1)]);
  });

  it('is not changed with the list it was made from', () => {
    const given = [column('id')];
    const columns = withColumnsCache(given);
    given.push(column('email'));

    expect(names(columns)).toBe('id');
    expect(Object.isFrozen(columns)).toBe(true);
  });

  it('refuses anything but plain columns, such as a parameter', () => {
    expect(() => withColumnsCache([ProjectionItem.of('one', ParamRef.of(1))])).toThrow(
      '"one" in it is not a plain column',
    );
  });

  it('is told from any other list, also from a copy of it', () => {
    const other = Object.freeze([column('id')]);
    const columns = withColumnsCache(other);

    expect([columns, other, [...columns]].map(hasColumnsCache)).toEqual([true, false, false]);
  });
});

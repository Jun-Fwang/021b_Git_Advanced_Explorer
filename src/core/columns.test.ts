import { describe, expect, it } from 'vitest';
import { clampWidth, DEFAULT_COLUMNS, gridColumns, moveColumn, parseColumns, totalWidth } from './columns';

describe('parseColumns', () => {
  it('falls back to the default for missing or broken parts', () => {
    expect(parseColumns(null)).toEqual(DEFAULT_COLUMNS);
    expect(parseColumns({ order: ['size', 'x'], widths: { size: 'x' } })).toEqual(DEFAULT_COLUMNS);
  });

  it('keeps a valid order and clamps widths', () => {
    const got = parseColumns({ order: ['size', 'name', 'modified', 'type'], widths: { name: 10, type: 5000 } });
    // The memo column of a later version joins at the end.
    expect(got.order).toEqual(['size', 'name', 'modified', 'type', 'memo']);
    expect(got.widths.name).toBe(80);
    expect(got.widths.type).toBe(1200);
    expect(got.widths.size).toBe(DEFAULT_COLUMNS.widths.size);
  });
});

describe('moveColumn', () => {
  const order = DEFAULT_COLUMNS.order;
  it('moves left and right', () => {
    expect(moveColumn(order, 'modified', 0)).toEqual(['modified', 'name', 'size', 'type', 'memo']);
    expect(moveColumn(order, 'name', 5)).toEqual(['size', 'type', 'modified', 'memo', 'name']);
    expect(moveColumn(order, 'name', 2)).toEqual(['size', 'name', 'type', 'modified', 'memo']);
  });

  it('leaves the order alone when dropped on itself', () => {
    expect(moveColumn(order, 'size', 1)).toEqual(order);
    expect(moveColumn(order, 'size', 2)).toEqual(order);
  });
});

describe('widths', () => {
  it('clamps to the column minimum', () => {
    expect(clampWidth('name', 3)).toBe(80);
    expect(clampWidth('size', 3)).toBe(40);
    expect(clampWidth('size', 99.6)).toBe(100);
  });

  it('builds the grid template in column order', () => {
    expect(gridColumns(DEFAULT_COLUMNS)).toBe('240px 80px 110px 124px 200px minmax(0, 1fr)');
    expect(totalWidth(DEFAULT_COLUMNS)).toBe(754);
  });
});

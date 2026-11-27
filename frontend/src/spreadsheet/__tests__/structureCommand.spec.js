import { describe, expect, it } from 'vitest';
import { createTextCell } from '../core/cell.js';
import { createGridLayout } from '../layout/gridLayout.js';
import { SparseCellStore } from '../store/sparseCellStore.js';
import { SparseStyleStore } from '../store/sparseStyleStore.js';
import {
  createCellShiftCommand,
  createDeleteColumnsCommand,
  createDeleteRowsCommand,
  createInsertColumnsCommand,
  createInsertRowsCommand,
} from '../commands/structureCommand.js';

function setup() {
  const layout = createGridLayout({ rowCount: 100, columnCount: 20 });
  const store = new SparseCellStore();
  const styleStore = new SparseStyleStore();
  const context = { store, styleStore, layout };
  return { layout, store, styleStore, context };
}

describe('structureCommand 行/列结构操作', () => {
  it('插入行迁移单元格、样式层与尺寸层，并可撤销', () => {
    const { layout, store, styleStore, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(4, 1, createTextCell('B'));
    styleStore.set(0, 0, { bold: true });
    styleStore.setRowStyle(4, { italic: true });
    layout.setRowHeight(4, 40);
    layout.hideRow(6);

    const command = createInsertRowsCommand({ start: 2, count: 2, rowLimit: 100 });
    command.execute(context);

    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(6, 1).rawInput).toBe('B');
    expect(styleStore.get(0, 0).bold).toBe(true);
    expect(styleStore.getRowStyle(6).italic).toBe(true);
    expect(layout.rowSizeOf(6)).toBe(40);
    expect(layout.isRowHidden(8)).toBe(true);

    command.undo(context);
    expect(store.get(4, 1).rawInput).toBe('B');
    expect(layout.rowSizeOf(4)).toBe(40);
    expect(layout.isRowHidden(6)).toBe(true);
  });

  it('删除行丢弃区间并前移，撤销恢复', () => {
    const { layout, store, styleStore, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(2, 0, createTextCell('被删'));
    store.set(4, 0, createTextCell('C'));
    styleStore.setColumnStyle(0, { bold: true });
    layout.setRowHeight(4, 36);

    const command = createDeleteRowsCommand({ start: 1, count: 2, rowLimit: 100 });
    command.execute(context);

    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(2, 0).rawInput).toBe('C');
    expect(store.get(3, 0)).toBeUndefined();
    expect(layout.rowSizeOf(2)).toBe(36);

    command.undo(context);
    expect(store.get(2, 0).rawInput).toBe('被删');
    expect(store.get(4, 0).rawInput).toBe('C');
    expect(layout.rowSizeOf(4)).toBe(36);
  });

  it('插入列迁移单元格与列样式', () => {
    const { store, styleStore, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(0, 3, createTextCell('D'));
    styleStore.setColumnStyle(3, { italic: true });

    const command = createInsertColumnsCommand({ start: 1, count: 2, columnLimit: 20 });
    command.execute(context);

    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(0, 5).rawInput).toBe('D');
    expect(styleStore.getColumnStyle(5).italic).toBe(true);

    command.undo(context);
    expect(store.get(0, 3).rawInput).toBe('D');
  });

  it('删除列并前移', () => {
    const { store, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(0, 1, createTextCell('B'));
    store.set(0, 3, createTextCell('D'));

    const command = createDeleteColumnsCommand({ start: 1, count: 2, columnLimit: 20 });
    command.execute(context);

    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(0, 1).rawInput).toBe('D');

    command.undo(context);
    expect(store.get(0, 1).rawInput).toBe('B');
    expect(store.get(0, 3).rawInput).toBe('D');
  });

  it('超出上限时拒绝', () => {
    const { store, context } = setup();
    store.set(99, 0, createTextCell('last'));
    expect(() => createInsertRowsCommand({ start: 0, count: 2, rowLimit: 100 }).execute(context)).toThrow(
      RangeError,
    );
  });
});

describe('structureCommand 单元格位移', () => {
  it('右侧插入单元格并迁移单元格样式', () => {
    const { store, styleStore, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(0, 1, createTextCell('B'));
    styleStore.set(0, 1, { bold: true });

    const command = createCellShiftCommand({
      range: { startRow: 0, endRow: 0, startCol: 0, endCol: 0 },
      direction: 'right',
      mode: 'insert',
      rowLimit: 100,
      columnLimit: 20,
    });
    command.execute(context);

    expect(store.get(0, 0)).toBeUndefined();
    expect(store.get(0, 1).rawInput).toBe('A');
    expect(store.get(0, 2).rawInput).toBe('B');
    expect(styleStore.get(0, 2).bold).toBe(true);

    command.undo(context);
    expect(store.get(0, 0).rawInput).toBe('A');
    expect(styleStore.get(0, 1).bold).toBe(true);
  });

  it('左侧删除单元格并前移，撤销恢复', () => {
    const { store, context } = setup();
    store.set(0, 0, createTextCell('A'));
    store.set(0, 1, createTextCell('B'));
    store.set(0, 2, createTextCell('C'));

    const command = createCellShiftCommand({
      range: { startRow: 0, endRow: 0, startCol: 0, endCol: 0 },
      direction: 'left',
      mode: 'delete',
      rowLimit: 100,
      columnLimit: 20,
    });
    command.execute(context);

    expect(store.get(0, 0).rawInput).toBe('B');
    expect(store.get(0, 1).rawInput).toBe('C');
    expect(store.get(0, 2)).toBeUndefined();

    command.undo(context);
    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(0, 2).rawInput).toBe('C');
  });
});

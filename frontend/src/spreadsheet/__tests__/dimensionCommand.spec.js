import { describe, expect, it } from 'vitest';
import { createGridLayout } from '../layout/gridLayout.js';
import {
  createHideRowsCommand,
  createResizeColumnsCommand,
  createResizeRowsCommand,
  createShowRowsCommand,
} from '../commands/dimensionCommand.js';

function setup() {
  const layout = createGridLayout({ rowCount: 100, columnCount: 20 });
  return { layout };
}

describe('dimensionCommand', () => {
  it('隐藏保留自定义尺寸，显示后恢复', () => {
    const { layout } = setup();
    layout.setRowHeight(2, 48);
    const context = { layout };

    const hide = createHideRowsCommand({ rows: [2] });
    hide.execute(context);
    expect(layout.rowHeightOf(2)).toBe(0);
    expect(layout.isRowHidden(2)).toBe(true);
    expect(layout.rowSizeOf(2)).toBe(48);

    hide.undo(context);
    expect(layout.rowHeightOf(2)).toBe(48);

    layout.hideRow(2);
    const show = createShowRowsCommand({ rows: [2] });
    show.execute(context);
    expect(layout.rowHeightOf(2)).toBe(48);
    show.undo(context);
    expect(layout.isRowHidden(2)).toBe(true);
    expect(layout.rowSizeOf(2)).toBe(48);
  });

  it('调整行高/列宽可撤销', () => {
    const { layout } = setup();
    layout.setRowHeight(1, 30);
    layout.setColumnWidth(2, 120);
    const context = { layout };

    const resizeRow = createResizeRowsCommand({ rows: [1], size: 60 });
    resizeRow.execute(context);
    expect(layout.rowSizeOf(1)).toBe(60);
    resizeRow.undo(context);
    expect(layout.rowSizeOf(1)).toBe(30);

    const resizeColumn = createResizeColumnsCommand({ columns: [2], size: 180 });
    resizeColumn.execute(context);
    expect(layout.columnSizeOf(2)).toBe(180);
    resizeColumn.undo(context);
    expect(layout.columnSizeOf(2)).toBe(120);
  });
});

/**
 * 尺寸/隐藏命令：隐藏、显示、调整行高/列宽。
 *
 * 命令只通过 layout 提供的隐藏与尺寸接口操作，撤销时恢复原尺寸和隐藏状态，
 * 不把隐藏实现为“把自定义尺寸覆盖成 0”。
 */

function captureRows(layout, rows) {
  return rows.map((index) => ({
    index,
    size: layout.rowSizeOf(index),
    hidden: layout.isRowHidden(index),
  }));
}

function captureColumns(layout, columns) {
  return columns.map((index) => ({
    index,
    size: layout.columnSizeOf(index),
    hidden: layout.isColumnHidden(index),
  }));
}

function restoreRows(layout, entries) {
  for (const entry of entries) {
    layout.setRowHeight(entry.index, entry.size);
    if (entry.hidden) {
      layout.hideRow(entry.index);
    }
  }
}

function restoreColumns(layout, entries) {
  for (const entry of entries) {
    layout.setColumnWidth(entry.index, entry.size);
    if (entry.hidden) {
      layout.hideColumn(entry.index);
    }
  }
}

function uniqueIndices(indices) {
  return [...new Set(indices)].sort((a, b) => a - b);
}

/**
 * 隐藏行。
 *
 * @param {{ rows: number[] }} params 参数
 * @returns {object} 命令
 */
export function createHideRowsCommand({ rows }) {
  let before = null;
  const indices = uniqueIndices(rows);
  return {
    type: 'HIDE_ROWS',
    execute({ layout }) {
      if (!before) {
        before = captureRows(layout, indices);
      }
      for (const row of indices) {
        layout.hideRow(row);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreRows(layout, before ?? []);
    },
  };
}

/**
 * 显示行。
 *
 * @param {{ rows: number[] }} params 参数
 * @returns {object} 命令
 */
export function createShowRowsCommand({ rows }) {
  let before = null;
  const indices = uniqueIndices(rows);
  return {
    type: 'SHOW_ROWS',
    execute({ layout }) {
      if (!before) {
        before = captureRows(layout, indices);
      }
      for (const row of indices) {
        layout.showRow(row);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreRows(layout, before ?? []);
    },
  };
}

/**
 * 隐藏列。
 *
 * @param {{ columns: number[] }} params 参数
 * @returns {object} 命令
 */
export function createHideColumnsCommand({ columns }) {
  let before = null;
  const indices = uniqueIndices(columns);
  return {
    type: 'HIDE_COLUMNS',
    execute({ layout }) {
      if (!before) {
        before = captureColumns(layout, indices);
      }
      for (const col of indices) {
        layout.hideColumn(col);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreColumns(layout, before ?? []);
    },
  };
}

/**
 * 显示列。
 *
 * @param {{ columns: number[] }} params 参数
 * @returns {object} 命令
 */
export function createShowColumnsCommand({ columns }) {
  let before = null;
  const indices = uniqueIndices(columns);
  return {
    type: 'SHOW_COLUMNS',
    execute({ layout }) {
      if (!before) {
        before = captureColumns(layout, indices);
      }
      for (const col of indices) {
        layout.showColumn(col);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreColumns(layout, before ?? []);
    },
  };
}

/**
 * 调整行高。
 *
 * @param {{ rows: number[], size: number, beforeSizes?: number[] }} params 参数
 * @returns {object} 命令
 */
export function createResizeRowsCommand({ rows, size, beforeSizes }) {
  let before = null;
  const indices = uniqueIndices(rows);
  return {
    type: 'RESIZE_ROWS',
    execute({ layout }) {
      if (!before) {
        before = indices.map((index, offset) => ({
          index,
          size: beforeSizes?.[offset] ?? layout.rowSizeOf(index),
          hidden: layout.isRowHidden(index),
        }));
      }
      for (const row of indices) {
        layout.setRowHeight(row, size);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreRows(layout, before ?? []);
    },
  };
}

/**
 * 调整列宽。
 *
 * @param {{ columns: number[], size: number, beforeSizes?: number[] }} params 参数
 * @returns {object} 命令
 */
export function createResizeColumnsCommand({ columns, size, beforeSizes }) {
  let before = null;
  const indices = uniqueIndices(columns);
  return {
    type: 'RESIZE_COLUMNS',
    execute({ layout }) {
      if (!before) {
        before = indices.map((index, offset) => ({
          index,
          size: beforeSizes?.[offset] ?? layout.columnSizeOf(index),
          hidden: layout.isColumnHidden(index),
        }));
      }
      for (const col of indices) {
        layout.setColumnWidth(col, size);
      }
      return { layoutChanged: true };
    },
    undo({ layout }) {
      restoreColumns(layout, before ?? []);
    },
  };
}

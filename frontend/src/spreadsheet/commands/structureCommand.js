/**
 * 结构操作命令：插入/删除整行、整列，以及单元格位移插入/删除。
 *
 * 所有迁移只遍历稀疏记录；撤销保存操作前的完整稀疏快照。
 * 结构操作不会静默丢弃越过逻辑上限的数据：越界时抛错，由网格提示并拒绝。
 */

function assertPositiveCount(count) {
  if (!Number.isInteger(count) || count <= 0) {
    throw new RangeError('结构操作数量必须是正整数');
  }
}

function parseCellKey(key) {
  const separator = key.indexOf(':');
  return {
    row: Number(key.slice(0, separator)),
    col: Number(key.slice(separator + 1)),
  };
}

function cellKey(row, col) {
  return `${row}:${col}`;
}

function maxRowMetadata(cells, styles, rowsSnapshot) {
  let max = -1;
  for (const { row } of cells) {
    max = Math.max(max, row);
  }
  for (const key of styles.cellStyles.keys()) {
    max = Math.max(max, parseCellKey(key).row);
  }
  for (const row of styles.rowStyles.keys()) {
    max = Math.max(max, row);
  }
  for (const row of rowsSnapshot.overrides.keys()) {
    max = Math.max(max, row);
  }
  for (const row of rowsSnapshot.hidden) {
    max = Math.max(max, row);
  }
  return max;
}

function maxColumnMetadata(cells, styles, columnsSnapshot) {
  let max = -1;
  for (const { col } of cells) {
    max = Math.max(max, col);
  }
  for (const key of styles.cellStyles.keys()) {
    max = Math.max(max, parseCellKey(key).col);
  }
  for (const col of styles.columnStyles.keys()) {
    max = Math.max(max, col);
  }
  for (const col of columnsSnapshot.overrides.keys()) {
    max = Math.max(max, col);
  }
  for (const col of columnsSnapshot.hidden) {
    max = Math.max(max, col);
  }
  return max;
}

function collectState({ store, styleStore, layout }) {
  return {
    cells: [...store.entries()],
    styles: styleStore.snapshot(),
    rows: layout.rows.snapshot(),
    columns: layout.columns.snapshot(),
  };
}

function restoreState({ store, styleStore, layout }, state) {
  store.clear();
  for (const { row, col, cell } of state.cells) {
    store.set(row, col, cell);
  }
  styleStore.restore(state.styles);
  layout.rows.restore(state.rows);
  layout.columns.restore(state.columns);
}

function transformRows({ store, styleStore, layout }, start, count, mode) {
  const end = start + count;
  const shift = (value) =>
    mode === 'insert'
      ? value >= start
        ? value + count
        : value
      : value >= end
        ? value - count
        : value;
  const keep = (value) => mode === 'insert' || value < start || value >= end;

  const cells = [...store.entries()];
  store.clear();
  for (const { row, col, cell } of cells) {
    if (!keep(row)) {
      continue;
    }
    store.set(shift(row), col, cell);
  }

  const styles = styleStore.snapshot();
  const nextCellStyles = new Map();
  for (const [key, style] of styles.cellStyles) {
    const { row, col } = parseCellKey(key);
    if (keep(row)) {
      nextCellStyles.set(cellKey(shift(row), col), style);
    }
  }
  const nextRowStyles = new Map();
  for (const [row, style] of styles.rowStyles) {
    if (keep(row)) {
      nextRowStyles.set(shift(row), style);
    }
  }
  styleStore.restore({
    cellStyles: nextCellStyles,
    rowStyles: nextRowStyles,
    columnStyles: styles.columnStyles,
    sheetStyle: styles.sheetStyle,
  });

  if (mode === 'insert') {
    layout.insertRows(start, count);
  } else {
    layout.deleteRows(start, count);
  }
}

function transformColumns({ store, styleStore, layout }, start, count, mode) {
  const end = start + count;
  const shift = (value) =>
    mode === 'insert'
      ? value >= start
        ? value + count
        : value
      : value >= end
        ? value - count
        : value;
  const keep = (value) => mode === 'insert' || value < start || value >= end;

  const cells = [...store.entries()];
  store.clear();
  for (const { row, col, cell } of cells) {
    if (!keep(col)) {
      continue;
    }
    store.set(row, shift(col), cell);
  }

  const styles = styleStore.snapshot();
  const nextCellStyles = new Map();
  for (const [key, style] of styles.cellStyles) {
    const { row, col } = parseCellKey(key);
    if (keep(col)) {
      nextCellStyles.set(cellKey(row, shift(col)), style);
    }
  }
  const nextColumnStyles = new Map();
  for (const [col, style] of styles.columnStyles) {
    if (keep(col)) {
      nextColumnStyles.set(shift(col), style);
    }
  }
  styleStore.restore({
    cellStyles: nextCellStyles,
    rowStyles: styles.rowStyles,
    columnStyles: nextColumnStyles,
    sheetStyle: styles.sheetStyle,
  });

  if (mode === 'insert') {
    layout.insertColumns(start, count);
  } else {
    layout.deleteColumns(start, count);
  }
}

function createRowCommand(mode, start, count, rowLimit) {
  let before = null;
  return {
    type: mode === 'insert' ? 'INSERT_ROWS' : 'DELETE_ROWS',
    execute(context) {
      assertPositiveCount(count);
      if (start < 0 || start + count > rowLimit) {
        throw new RangeError('结构操作超出工作表行列上限');
      }
      const { store, styleStore, layout } = context;
      if (mode === 'insert') {
        const current = collectState(context);
        const max = maxRowMetadata(current.cells, current.styles, current.rows);
        if (max + count >= rowLimit) {
          throw new RangeError('插入位置之后的非空数据会越过工作表上限');
        }
      }
      if (!before) {
        before = collectState(context);
      }
      transformRows({ store, styleStore, layout }, start, count, mode);
      return { layoutChanged: true };
    },
    undo(context) {
      if (before) {
        restoreState(context, before);
      }
    },
  };
}

function createColumnCommand(mode, start, count, columnLimit) {
  let before = null;
  return {
    type: mode === 'insert' ? 'INSERT_COLUMNS' : 'DELETE_COLUMNS',
    execute(context) {
      assertPositiveCount(count);
      if (start < 0 || start + count > columnLimit) {
        throw new RangeError('结构操作超出工作表行列上限');
      }
      const { store, styleStore, layout } = context;
      if (mode === 'insert') {
        const current = collectState(context);
        const max = maxColumnMetadata(current.cells, current.styles, current.columns);
        if (max + count >= columnLimit) {
          throw new RangeError('插入位置之后的非空数据会越过工作表上限');
        }
      }
      if (!before) {
        before = collectState(context);
      }
      transformColumns({ store, styleStore, layout }, start, count, mode);
      return { layoutChanged: true };
    },
    undo(context) {
      if (before) {
        restoreState(context, before);
      }
    },
  };
}

export function createInsertRowsCommand({ start, count, rowLimit }) {
  return createRowCommand('insert', start, count, rowLimit);
}

export function createDeleteRowsCommand({ start, count, rowLimit }) {
  return createRowCommand('delete', start, count, rowLimit);
}

export function createInsertColumnsCommand({ start, count, columnLimit }) {
  return createColumnCommand('insert', start, count, columnLimit);
}

export function createDeleteColumnsCommand({ start, count, columnLimit }) {
  return createColumnCommand('delete', start, count, columnLimit);
}

/**
 * 单元格位移插入/删除。
 */
export function createCellShiftCommand({
  range,
  direction,
  mode,
  rowLimit,
  columnLimit,
}) {
  let before = null;
  const rowCount = range.endRow - range.startRow + 1;
  const columnCount = range.endCol - range.startCol + 1;
  const horizontal = direction === 'right' || direction === 'left';
  const shiftCount = horizontal ? columnCount : rowCount;

  function validate(store, styleStore) {
    if (mode === 'insert') {
      const limit = horizontal ? columnLimit : rowLimit;
      const start = horizontal ? range.startCol : range.startRow;
      const max = (() => {
        let value = -1;
        for (const { row, col } of store.entries()) {
          const inBand = horizontal
            ? row >= range.startRow && row <= range.endRow
            : col >= range.startCol && col <= range.endCol;
          if (inBand) {
            value = Math.max(value, horizontal ? col : row);
          }
        }
        for (const key of styleStore.snapshot().cellStyles.keys()) {
          const cell = parseCellKey(key);
          const inBand = horizontal
            ? cell.row >= range.startRow && cell.row <= range.endRow
            : cell.col >= range.startCol && cell.col <= range.endCol;
          if (inBand) {
            value = Math.max(value, horizontal ? cell.col : cell.row);
          }
        }
        return value;
      })();
      if (start + shiftCount > limit) {
        throw new RangeError('单元格插入超出工作表上限');
      }
      if (max >= limit - shiftCount) {
        throw new RangeError('插入会移动非空数据越过工作表上限');
      }
    }
  }

  return {
    type: 'SHIFT_CELLS',
    execute({ store, styleStore }) {
      const currentStyles = styleStore.snapshot();
      validate(store, styleStore);
      if (!before) {
        before = { cells: [...store.entries()], styles: currentStyles };
      }

      const cells = [...store.entries()];
      store.clear();
      const nextStyles = new Map();
      for (const { row, col, cell } of cells) {
        if (mode === 'insert') {
          if (direction === 'right' && row >= range.startRow && row <= range.endRow && col >= range.startCol) {
            store.set(row, col + shiftCount, cell);
          } else if (
            direction === 'down' &&
            col >= range.startCol &&
            col <= range.endCol &&
            row >= range.startRow
          ) {
            store.set(row + shiftCount, col, cell);
          } else {
            store.set(row, col, cell);
          }
        } else if (direction === 'left') {
          if (row >= range.startRow && row <= range.endRow) {
            if (col >= range.startCol && col <= range.endCol) {
              continue;
            }
            if (col > range.endCol) {
              store.set(row, col - shiftCount, cell);
              continue;
            }
          }
          store.set(row, col, cell);
        } else {
          if (col >= range.startCol && col <= range.endCol) {
            if (row >= range.startRow && row <= range.endRow) {
              continue;
            }
            if (row > range.endRow) {
              store.set(row - shiftCount, col, cell);
              continue;
            }
          }
          store.set(row, col, cell);
        }
      }

      for (const [key, style] of currentStyles.cellStyles) {
        const { row, col } = parseCellKey(key);
        if (mode === 'insert') {
          if (direction === 'right' && row >= range.startRow && row <= range.endRow && col >= range.startCol) {
            nextStyles.set(cellKey(row, col + shiftCount), style);
          } else if (
            direction === 'down' &&
            col >= range.startCol &&
            col <= range.endCol &&
            row >= range.startRow
          ) {
            nextStyles.set(cellKey(row + shiftCount, col), style);
          } else {
            nextStyles.set(key, style);
          }
        } else if (direction === 'left') {
          if (row >= range.startRow && row <= range.endRow) {
            if (col >= range.startCol && col <= range.endCol) {
              continue;
            }
            if (col > range.endCol) {
              nextStyles.set(cellKey(row, col - shiftCount), style);
              continue;
            }
          }
          nextStyles.set(key, style);
        } else {
          if (col >= range.startCol && col <= range.endCol) {
            if (row >= range.startRow && row <= range.endRow) {
              continue;
            }
            if (row > range.endRow) {
              nextStyles.set(cellKey(row - shiftCount, col), style);
              continue;
            }
          }
          nextStyles.set(key, style);
        }
      }

      styleStore.restore({
        cellStyles: nextStyles,
        rowStyles: currentStyles.rowStyles,
        columnStyles: currentStyles.columnStyles,
        sheetStyle: currentStyles.sheetStyle,
      });
      return { structure: 'shift-cells' };
    },
    undo({ store, styleStore }) {
      if (!before) {
        return;
      }
      store.clear();
      for (const { row, col, cell } of before.cells) {
        store.set(row, col, cell);
      }
      styleStore.restore(before.styles);
    },
  };
}

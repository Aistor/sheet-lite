import { createTextCell, isEmptyInput } from '../core/cell.js';

function keyOf(row, col) {
  return `${row}:${col}`;
}

function collectEntries(store, ranges) {
  const entries = new Map();
  for (const range of ranges) {
    for (const { row, col, cell } of store.entriesInRange(range)) {
      entries.set(keyOf(row, col), { row, col, cell });
    }
  }
  return [...entries.values()];
}

function restoreEntries(store, entries) {
  for (const { row, col } of entries) {
    store.delete(row, col);
  }
  for (const { row, col, cell } of entries) {
    if (cell !== undefined) {
      store.set(row, col, cell);
    }
  }
}

function writeCells(store, cells) {
  for (const { row, col, input } of cells) {
    if (isEmptyInput(input)) {
      store.delete(row, col);
    } else {
      store.set(row, col, createTextCell(input));
    }
  }
}

/**
 * 清除区域内所有非空单元格内容（保留样式层）。
 *
 * @param {{ range: object }} params 参数
 * @returns {object} 命令
 */
export function createClearRangeCommand({ range }) {
  let before = [];
  return {
    type: 'CLEAR_RANGE',
    execute({ store }) {
      before = collectEntries(store, [range]);
      for (const { row, col } of before) {
        store.delete(row, col);
      }
      return { cleared: before.length };
    },
    undo({ store }) {
      restoreEntries(store, before);
    },
  };
}

/**
 * 把稀疏源单元格写入目标矩形，并清空目标矩形原有内容。
 *
 * 样式不参与粘贴；目标单元格的样式层保留。
 *
 * @param {{ targetRange: object, cells: {row:number,col:number,input:string}[] }} params 参数
 * @returns {object} 命令
 */
export function createPasteRangeCommand({ targetRange, cells }) {
  let before = [];
  return {
    type: 'PASTE_RANGE',
    execute({ store }) {
      before = collectEntries(store, [targetRange]);
      for (const { row, col } of before) {
        store.delete(row, col);
      }
      writeCells(store, cells);
      return { pasted: cells.length };
    },
    undo({ store }) {
      for (const { row, col } of store.entriesInRange(targetRange)) {
        store.delete(row, col);
      }
      restoreEntries(store, before);
    },
  };
}

/**
 * 工作表内剪切移动：清空源与目标矩形，再把源内容写到目标。
 *
 * @param {{ sourceRange: object, targetRange: object, cells: {row:number,col:number,input:string}[] }} params 参数
 * @returns {object} 命令
 */
export function createMoveRangeCommand({ sourceRange, targetRange, cells }) {
  let before = [];
  return {
    type: 'MOVE_RANGE',
    execute({ store }) {
      before = collectEntries(store, [sourceRange, targetRange]);
      for (const { row, col } of before) {
        store.delete(row, col);
      }
      writeCells(store, cells);
      return { moved: cells.length };
    },
    undo({ store }) {
      for (const range of [sourceRange, targetRange]) {
        for (const { row, col } of store.entriesInRange(range)) {
          store.delete(row, col);
        }
      }
      restoreEntries(store, before);
    },
  };
}

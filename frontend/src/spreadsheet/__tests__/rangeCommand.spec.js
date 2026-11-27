import { describe, expect, it } from 'vitest';
import { createTextCell } from '../core/cell.js';
import { SparseCellStore } from '../store/sparseCellStore.js';
import {
  createClearRangeCommand,
  createMoveRangeCommand,
  createPasteRangeCommand,
} from '../commands/rangeCommand.js';

describe('rangeCommand', () => {
  it('清除内容并保留样式层（store 中仅移除单元格记录）', () => {
    const store = new SparseCellStore();
    store.set(0, 0, createTextCell('A'));
    store.set(1, 1, createTextCell('B'));
    const command = createClearRangeCommand({
      range: { startRow: 0, startCol: 0, endRow: 1, endCol: 1 },
    });
    command.execute({ store });

    expect(store.get(0, 0)).toBeUndefined();
    expect(store.get(1, 1)).toBeUndefined();

    command.undo({ store });
    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(1, 1).rawInput).toBe('B');
  });

  it('粘贴覆盖目标内容并可撤销', () => {
    const store = new SparseCellStore();
    store.set(0, 0, createTextCell('旧'));
    const command = createPasteRangeCommand({
      targetRange: { startRow: 0, startCol: 0, endRow: 1, endCol: 1 },
      cells: [
        { row: 0, col: 0, input: '新' },
        { row: 1, col: 1, input: '值' },
      ],
    });
    command.execute({ store });

    expect(store.get(0, 0).rawInput).toBe('新');
    expect(store.get(1, 1).rawInput).toBe('值');

    command.undo({ store });
    expect(store.get(0, 0).rawInput).toBe('旧');
    expect(store.get(1, 1)).toBeUndefined();
  });

  it('剪切移动同时清空源并写入目标，撤销恢复两边', () => {
    const store = new SparseCellStore();
    store.set(0, 0, createTextCell('A'));
    store.set(1, 0, createTextCell('B'));
    store.set(5, 5, createTextCell('目标旧值'));

    const command = createMoveRangeCommand({
      sourceRange: { startRow: 0, startCol: 0, endRow: 1, endCol: 0 },
      targetRange: { startRow: 5, startCol: 5, endRow: 6, endCol: 5 },
      cells: [
        { row: 5, col: 5, input: 'A' },
        { row: 6, col: 5, input: 'B' },
      ],
    });
    command.execute({ store });

    expect(store.get(0, 0)).toBeUndefined();
    expect(store.get(1, 0)).toBeUndefined();
    expect(store.get(5, 5).rawInput).toBe('A');
    expect(store.get(6, 5).rawInput).toBe('B');

    command.undo({ store });
    expect(store.get(0, 0).rawInput).toBe('A');
    expect(store.get(1, 0).rawInput).toBe('B');
    expect(store.get(5, 5).rawInput).toBe('目标旧值');
  });
});

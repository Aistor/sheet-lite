import { describe, expect, it } from 'vitest';
import { buildContextMenu } from '../interaction/contextMenu.js';

function labels(menu) {
  return menu.groups.flatMap((group) => group.items.map((entry) => entry.label));
}

describe('buildContextMenu', () => {
  it('单元格菜单顺序固定，插入/删除在 G-2 前禁用', () => {
    const menu = buildContextMenu('cell');
    expect(labels(menu)).toEqual(['剪切', '复制', '粘贴', '插入', '删除', '清除']);
    const items = menu.groups.flatMap((group) => group.items);
    expect(items.find((entry) => entry.id === 'insert').disabled).toBe(true);
    expect(items.find((entry) => entry.id === 'delete').disabled).toBe(true);
    expect(items.find((entry) => entry.id === 'insert').hint).toContain('G-2');
  });

  it('列头菜单顺序固定', () => {
    const menu = buildContextMenu('column');
    expect(labels(menu)).toEqual([
      '剪切',
      '复制',
      '粘贴',
      '插入列',
      '删除列',
      '清除列',
      '隐藏列',
      '调整列宽',
    ]);
  });

  it('行头菜单顺序固定，尺寸项写作行高', () => {
    const menu = buildContextMenu('row');
    expect(labels(menu)).toEqual([
      '剪切',
      '复制',
      '粘贴',
      '插入行',
      '删除行',
      '清除行',
      '隐藏行',
      '调整行高',
    ]);
  });

  it('粘贴禁用态随剪贴板状态变化', () => {
    const enabled = buildContextMenu('cell', { canPaste: true });
    const disabled = buildContextMenu('cell', { canPaste: false });
    const pasteOf = (menu) =>
      menu.groups.flatMap((group) => group.items).find((entry) => entry.id === 'paste');
    expect(pasteOf(enabled).disabled).toBe(false);
    expect(pasteOf(disabled).disabled).toBe(true);

    const noCopy = buildContextMenu('cell', { canCopy: false });
    const cutOf = (menu) =>
      menu.groups.flatMap((group) => group.items).find((entry) => entry.id === 'cut');
    expect(cutOf(noCopy).disabled).toBe(true);
  });
});

/**
 * 右键菜单模型。
 *
 * 菜单分为剪切板组与结构/清除组；右键菜单组件只消费该模型，
 * 不直接访问 Store。G-1 中插入/删除保留位置但禁用。
 */

const G2_HINT = '结构操作（G-2）';

function item(id, label, { disabled = false, hint = '' } = {}) {
  return { id, label, disabled, hint };
}

function clipboardGroup({ canPaste, canCopy }) {
  return [
    item('cut', '剪切', { disabled: !canCopy, hint: canCopy ? '' : '选区过大' }),
    item('copy', '复制', { disabled: !canCopy, hint: canCopy ? '' : '选区过大' }),
    item('paste', '粘贴', { disabled: !canPaste, hint: canPaste ? '' : '剪贴板为空' }),
  ];
}

/**
 * 生成右键菜单。
 *
 * @param {'cell' | 'row' | 'column'} kind 目标类型
 * @param {object} [options] 状态
 * @param {boolean} [options.canPaste] 是否可粘贴
 * @param {boolean} [options.canCopy] 选区是否可复制
 * @param {boolean} [options.hideDisabled] 隐藏项是否禁用
 * @returns {{ groups: { items: object[] }[] }} 菜单模型
 */
export function buildContextMenu(
  kind,
  { canPaste = true, canCopy = true, hideDisabled = false } = {},
) {
  if (kind === 'column') {
    return {
      groups: [
        { items: clipboardGroup({ canPaste, canCopy }) },
        {
          items: [
            item('insert-column', '插入列', { disabled: true, hint: G2_HINT }),
            item('delete-column', '删除列', { disabled: true, hint: G2_HINT }),
            item('clear-column', '清除列'),
            item('hide-column', '隐藏列', { disabled: hideDisabled }),
            item('resize-column', '调整列宽'),
          ],
        },
      ],
    };
  }

  if (kind === 'row') {
    return {
      groups: [
        { items: clipboardGroup({ canPaste, canCopy }) },
        {
          items: [
            item('insert-row', '插入行', { disabled: true, hint: G2_HINT }),
            item('delete-row', '删除行', { disabled: true, hint: G2_HINT }),
            item('clear-row', '清除行'),
            item('hide-row', '隐藏行', { disabled: hideDisabled }),
            item('resize-row', '调整行高'),
          ],
        },
      ],
    };
  }

  return {
    groups: [
      { items: clipboardGroup({ canPaste, canCopy }) },
      {
        items: [
          item('insert', '插入', { disabled: true, hint: G2_HINT }),
          item('delete', '删除', { disabled: true, hint: G2_HINT }),
          item('clear', '清除'),
        ],
      },
    ],
  };
}

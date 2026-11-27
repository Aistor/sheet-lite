/**
 * Canvas 文本布局辅助：字体字符串与按宽度换行。
 *
 * 测量函数由调用方注入，渲染器用真实 Canvas，自动行高用离屏 Canvas。
 */

export function fontFamilyCss(fontFamily) {
  if (!fontFamily) {
    return '"Segoe UI", "PingFang SC", sans-serif';
  }
  return `"${fontFamily}", "Segoe UI", "PingFang SC", sans-serif`;
}

export function fontString(style) {
  return `${style.italic ? 'italic ' : ''}${style.bold ? '700 ' : ''}${
    style.fontSize
  }px ${fontFamilyCss(style.fontFamily)}`;
}

/**
 * 按最大宽度把文本拆成多行，支持显式换行；中文按字符拆分。
 *
 * @param {string} text 文本
 * @param {number} maxWidth 最大宽度
 * @param {(text: string) => { width: number }} measure 测量函数
 * @returns {string[]} 行数组
 */
export function wrapTextLines(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of String(text).split(/\r?\n/)) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }
    let current = '';
    for (const char of paragraph) {
      const candidate = current + char;
      if (current !== '' && measure(candidate).width > maxWidth) {
        lines.push(current);
        current = char;
      } else {
        current = candidate;
      }
    }
    lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

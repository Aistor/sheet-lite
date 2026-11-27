import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, isDefaultStyle, mergeStyle, normalizeStyle, stylesEqual } from '../core/style.js';

describe('样式模型', () => {
  it('规范化补丁并回退默认值', () => {
    const style = normalizeStyle({ bold: true, align: 'center', numberFormat: 'number' });

    expect(style.bold).toBe(true);
    expect(style.align).toBe('center');
    expect(style.numberFormat).toBe('number');
    expect(style.italic).toBe(false);
    expect(style.textColor).toBe(DEFAULT_STYLE.textColor);
    expect(style.borders).toEqual({ top: false, right: false, bottom: false, left: false });
  });

  it('非法枚举回退默认值', () => {
    const style = normalizeStyle({ align: 'justify', numberFormat: 'currency' });

    expect(style.align).toBe('left');
    expect(style.numberFormat).toBe('general');
  });

  it('合并补丁时保留未覆盖字段与边框', () => {
    const base = normalizeStyle({ bold: true, borders: { top: true } });
    const merged = mergeStyle(base, { backgroundColor: '#fff2cc', borders: { bottom: true } });

    expect(merged.bold).toBe(true);
    expect(merged.backgroundColor).toBe('#fff2cc');
    expect(merged.borders.top).toBe(true);
    expect(merged.borders.bottom).toBe(true);
    expect(merged.borders.left).toBe(false);
  });

  it('UI-2 字段规范化与非法值回退', () => {
    const style = normalizeStyle({
      fontFamily: 'Arial',
      fontSize: 18.6,
      underline: true,
      strike: true,
      verticalAlign: 'bottom',
      wrapText: true,
      rotation: -45,
      decimals: 3,
    });

    expect(style.fontFamily).toBe('Arial');
    expect(style.fontSize).toBe(19);
    expect(style.underline).toBe(true);
    expect(style.strike).toBe(true);
    expect(style.verticalAlign).toBe('bottom');
    expect(style.wrapText).toBe(true);
    expect(style.rotation).toBe(-45);
    expect(style.decimals).toBe(3);

    const fallback = normalizeStyle({
      fontFamily: 'Comic Sans MS',
      fontSize: 200,
      verticalAlign: 'center',
      rotation: 30,
      decimals: 9,
    });
    expect(fallback.fontFamily).toBeNull();
    expect(fallback.fontSize).toBe(72);
    expect(fallback.verticalAlign).toBe('middle');
    expect(fallback.rotation).toBe(0);
    expect(fallback.decimals).toBeNull();
  });

  it('比较样式是否一致并识别默认样式', () => {
    expect(stylesEqual({}, DEFAULT_STYLE)).toBe(true);
    expect(stylesEqual({ bold: true }, DEFAULT_STYLE)).toBe(false);
    expect(isDefaultStyle(normalizeStyle({ align: 'left' }))).toBe(true);
  });
});

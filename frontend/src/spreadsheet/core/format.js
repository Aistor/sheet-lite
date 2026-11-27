import { DEFAULT_STYLE, normalizeStyle } from './style.js';

const formatterCache = new Map();

function numberFormatter(decimals) {
  const key = `number:${decimals}`;
  if (!formatterCache.has(key)) {
    formatterCache.set(
      key,
      new Intl.NumberFormat('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    );
  }
  return formatterCache.get(key);
}

function percentFormatter(decimals) {
  const key = `percent:${decimals}`;
  if (!formatterCache.has(key)) {
    formatterCache.set(
      key,
      new Intl.NumberFormat('zh-CN', {
        minimumFractionDigits: decimals ?? 0,
        maximumFractionDigits: decimals ?? 2,
      }),
    );
  }
  return formatterCache.get(key);
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/;

const pad = (value) => String(value).padStart(2, '0');

function formatDate(raw) {
  const match = DATE_ONLY.exec(raw.trim());
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function parseNumericValue(raw) {
  const text = String(raw ?? '').trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    return null;
  }
  const value = Number(text);
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    return null;
  }
  return value;
}

export function isSafeNumericInput(raw) {
  const value = parseNumericValue(raw);
  if (value === null) {
    return false;
  }
  const text = String(raw ?? '').trim();
  const digits = text
    .replace(/^[+-]/, '')
    .replace(/[eE].*$/, '')
    .replace('.', '')
    .replace(/^0+/, '');
  return digits.length <= 15;
}

/**
 * 按样式中的数字格式把原始输入转换为展示文本。
 *
 * 无法解析为数字/日期时保留原始输入，避免吞掉用户内容。
 * decimals 只对 number/percent 生效；显式设置时覆盖默认精度。
 *
 * @param {{ rawInput?: string } | undefined} cell 单元格
 * @param {object} [style] 样式
 * @returns {string} 展示文本
 */
export function formatCellText(cell, style) {
  const raw = cell?.rawInput ?? '';
  if (raw === '') {
    return '';
  }
  const resolved = normalizeStyle(style ?? DEFAULT_STYLE);

  switch (resolved.numberFormat) {
    case 'number': {
      const value = Number(raw);
      return Number.isFinite(value)
        ? numberFormatter(resolved.decimals ?? 2).format(value)
        : raw;
    }
    case 'percent': {
      const value = Number(raw);
      return Number.isFinite(value)
        ? `${percentFormatter(resolved.decimals).format(value * 100)}%`
        : raw;
    }
    case 'date':
      return formatDate(raw);
    default:
      return raw;
  }
}

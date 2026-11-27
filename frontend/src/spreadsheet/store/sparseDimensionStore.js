/**
 * 稀疏尺寸存储：行高/列宽的默认值 + 少量覆盖项 + 独立隐藏状态。
 *
 * 不创建完整尺寸数组；偏移量用“默认值 × 序号 + 覆盖增量前缀和”计算。
 * 隐藏不再复用尺寸 0：隐藏时保留用户自定义尺寸，显示后恢复原尺寸。
 */

/** 尺寸下限（0 仍兼容旧的“设为 0 即隐藏”调用，但内部转成隐藏状态）。 */
export const MIN_DIMENSION = 0;

/** 尺寸上限，避免 NaN/无穷大破坏滚动模型。 */
export const MAX_DIMENSION = 1000;

function assertIndex(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`索引必须是非负整数: ${value}`);
  }
}

function assertSize(value) {
  if (!Number.isFinite(value) || value < MIN_DIMENSION || value > MAX_DIMENSION) {
    throw new RangeError(`尺寸必须在 ${MIN_DIMENSION}..${MAX_DIMENSION} 之间: ${value}`);
  }
}

function upperBound(sorted, value) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

export class SparseDimensionStore {
  /**
   * @param {number} defaultSize 默认尺寸
   */
  constructor(defaultSize) {
    assertSize(defaultSize);
    this.defaultSize = defaultSize;
    this.overrides = new Map();
    this.hidden = new Set();
    this.sorted = [];
    this.prefix = [];
  }

  /**
   * 读取指定索引的可见尺寸（隐藏为 0）。
   *
   * @param {number} index 索引
   * @returns {number} 可见尺寸
   */
  get(index) {
    return this.isHidden(index) ? 0 : this.rawSize(index);
  }

  /**
   * 读取指定索引的原始尺寸（忽略隐藏）。
   *
   * @param {number} index 索引
   * @returns {number} 原始尺寸
   */
  rawSize(index) {
    assertIndex(index);
    return this.overrides.get(index) ?? this.defaultSize;
  }

  /**
   * 是否隐藏。
   *
   * @param {number} index 索引
   * @returns {boolean} 是否隐藏
   */
  isHidden(index) {
    return this.hidden.has(index);
  }

  /**
   * 隐藏指定索引，保留原始尺寸。
   *
   * @param {number} index 索引
   * @returns {SparseDimensionStore} 当前存储
   */
  hide(index) {
    assertIndex(index);
    this.hidden.add(index);
    this.rebuildIndex();
    return this;
  }

  /**
   * 显示指定索引，恢复原始尺寸。
   *
   * @param {number} index 索引
   * @returns {SparseDimensionStore} 当前存储
   */
  show(index) {
    assertIndex(index);
    this.hidden.delete(index);
    this.rebuildIndex();
    return this;
  }

  /**
   * 设置尺寸；0 兼容为隐藏，等于默认值时删除覆盖。
   *
   * @param {number} index 索引
   * @param {number} size 尺寸
   * @returns {SparseDimensionStore} 当前存储
   */
  set(index, size) {
    assertIndex(index);
    assertSize(size);
    if (size === 0) {
      this.hidden.add(index);
      this.rebuildIndex();
      return this;
    }
    this.hidden.delete(index);
    if (size === this.defaultSize) {
      this.overrides.delete(index);
    } else {
      this.overrides.set(index, size);
    }
    this.rebuildIndex();
    return this;
  }

  /**
   * 恢复默认尺寸并取消隐藏。
   *
   * @param {number} index 索引
   */
  reset(index) {
    this.overrides.delete(index);
    this.hidden.delete(index);
    this.rebuildIndex();
  }

  /**
   * 清除全部覆盖与隐藏状态。
   */
  resetAll() {
    this.overrides.clear();
    this.hidden.clear();
    this.rebuildIndex();
  }

  /**
   * 覆盖项数量（含隐藏项）。
   *
   * @returns {number} 数量
   */
  get size() {
    return this.overrides.size + this.hidden.size;
  }

  /**
   * 导出尺寸与隐藏状态快照。
   *
   * @returns {{ overrides: Map, hidden: Set }} 快照
   */
  snapshot() {
    return {
      overrides: new Map(this.overrides),
      hidden: new Set(this.hidden),
    };
  }

  /**
   * 从快照恢复尺寸与隐藏状态。
   *
   * @param {{ overrides: Map, hidden: Set }} snapshot 快照
   */
  restore(snapshot) {
    this.overrides = new Map(snapshot.overrides);
    this.hidden = new Set(snapshot.hidden);
    this.rebuildIndex();
  }

  /**
   * 在指定索引前插入若干行/列，后续覆盖与隐藏状态整体后移。
   *
   * @param {number} index 插入位置
   * @param {number} count 数量
   */
  insert(index, count) {
    assertIndex(index);
    if (!Number.isInteger(count) || count <= 0) {
      throw new RangeError(`插入数量必须是正整数: ${count}`);
    }
    const shift = (value) => (value >= index ? value + count : value);
    this.overrides = new Map(
      [...this.overrides.entries()].map(([key, value]) => [shift(key), value]),
    );
    this.hidden = new Set([...this.hidden].map(shift));
    this.rebuildIndex();
  }

  /**
   * 删除指定索引区间的行/列，后续覆盖与隐藏状态整体前移。
   *
   * @param {number} index 删除起点
   * @param {number} count 数量
   */
  delete(index, count) {
    assertIndex(index);
    if (!Number.isInteger(count) || count <= 0) {
      throw new RangeError(`删除数量必须是正整数: ${count}`);
    }
    const end = index + count;
    const shift = (value) => (value >= end ? value - count : value);
    const keep = (value) => value < index || value >= end;
    this.overrides = new Map(
      [...this.overrides.entries()]
        .filter(([key]) => keep(key))
        .map(([key, value]) => [shift(key), value]),
    );
    this.hidden = new Set([...this.hidden].filter(keep).map(shift));
    this.rebuildIndex();
  }

  /**
   * 计算指定索引之前的累计可见尺寸。
   *
   * @param {number} index 索引
   * @returns {number} 偏移
   */
  offsetOf(index) {
    assertIndex(index);
    const position = upperBound(this.sorted, index);
    const delta = position > 0 ? this.prefix[position - 1] : 0;
    return index * this.defaultSize + delta;
  }

  /**
   * 计算内容总可见尺寸。
   *
   * @param {number} count 索引数量
   * @returns {number} 总尺寸
   */
  total(count) {
    const delta = this.prefix.length > 0 ? this.prefix[this.prefix.length - 1] : 0;
    return Math.max(0, count * this.defaultSize + delta);
  }

  /**
   * 由像素偏移反查索引；隐藏索引会被跳过。
   *
   * @param {number} offset 偏移
   * @param {number} count 索引数量
   * @returns {number} 索引，全部隐藏时为 -1
   */
  indexAt(offset, count) {
    if (count <= 0) {
      return -1;
    }
    const total = this.total(count);
    if (total <= 0) {
      return -1;
    }
    const maxOffset = Math.max(0, total - 1);
    const target = Math.min(Math.max(0, offset), maxOffset);
    let low = 0;
    let high = count - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.offsetOf(middle) <= target) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    let index = low;
    while (index < count && this.isHidden(index)) {
      index += 1;
    }
    return index < count ? index : -1;
  }

  rebuildIndex() {
    const keys = new Set([...this.overrides.keys(), ...this.hidden]);
    this.sorted = [...keys].sort((a, b) => a - b);
    this.prefix = [];
    let running = 0;
    for (const index of this.sorted) {
      const visible = this.hidden.has(index) ? 0 : this.rawSize(index);
      running += visible - this.defaultSize;
      this.prefix.push(running);
    }
  }
}

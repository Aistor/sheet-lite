<template>
  <div ref="shellRef" class="grid-shell">
    <canvas ref="canvasRef" class="grid-canvas" aria-hidden="true"></canvas>
    <div
      ref="scrollerRef"
      class="grid-scroller"
      tabindex="0"
      role="grid"
      :aria-rowcount="layout.rowCount"
      :aria-colcount="layout.columnCount"
      aria-label="可编辑表格"
      @scroll.passive="handleScroll"
      @pointerdown="handlePointerDown"
      @pointermove="handleHoverMove"
      @dblclick="handleDoubleClick"
      @keydown="handleKeyDown"
      @paste="handlePaste"
      @contextmenu="handleContextMenu"
    >
      <div class="grid-spacer" :style="spacerStyle"></div>
    </div>
    <input
      v-if="editing"
      ref="editorRef"
      class="grid-editor"
      type="text"
      :style="editorStyle"
      :value="editing.initialValue"
      spellcheck="false"
      autocomplete="off"
      @input="handleEditorInput"
      @keydown="handleEditorKeyDown"
      @compositionstart="handleCompositionStart"
      @compositionend="handleCompositionEnd"
      @blur="commitEdit"
    />
    <div v-if="notice" class="grid-notice">{{ notice }}</div>
    <GridContextMenu
      :open="contextMenu.open"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :groups="contextMenu.groups"
      @select="handleContextMenuSelect"
      @close="closeContextMenu"
    />
    <GridDimensionDialog
      :open="dimensionDialog.open"
      :title="dimensionDialog.title"
      :value="dimensionDialog.value"
      @confirm="handleDimensionConfirm"
      @cancel="dimensionDialog.open = false"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { columnIndexToLabel, toA1 } from '@/spreadsheet/core/coordinates.js';
import { formatCellText, isSafeNumericInput, parseNumericValue } from '@/spreadsheet/core/format.js';
import {
  createAllSelection,
  createColumnSelection,
  createRowSelection,
  createSelection,
  extendColumnSelection,
  extendRowSelection,
  extendSelection,
  isSingleCellSelection,
  moveActiveCell,
  parseSelectionReference,
  selectionActiveCell,
  selectionRange,
} from '@/spreadsheet/core/selection.js';
import { createGridLayout } from '@/spreadsheet/layout/gridLayout.js';
import { cellScreenRect } from '@/spreadsheet/layout/editorRect.js';
import { createGridRenderer } from '@/spreadsheet/rendering/gridRenderer.js';
import { fontString, wrapTextLines } from '@/spreadsheet/rendering/textLayout.js';
import { SparseCellStore } from '@/spreadsheet/store/sparseCellStore.js';
import { SparseStyleStore } from '@/spreadsheet/store/sparseStyleStore.js';
import { createCommandManager } from '@/spreadsheet/commands/commandManager.js';
import { createSetCellCommand } from '@/spreadsheet/commands/setCellCommand.js';
import { createSetCellsBatchCommand } from '@/spreadsheet/commands/setCellsBatchCommand.js';
import { createSetRangeStyleCommand } from '@/spreadsheet/commands/setRangeStyleCommand.js';
import { createSetCellsStyleCommand } from '@/spreadsheet/commands/setCellsStyleCommand.js';
import { createSetAreaStyleCommand } from '@/spreadsheet/commands/setAreaStyleCommand.js';
import {
  createHideColumnsCommand,
  createHideRowsCommand,
  createResizeColumnsCommand,
  createResizeRowsCommand,
  createShowColumnsCommand,
  createShowRowsCommand,
} from '@/spreadsheet/commands/dimensionCommand.js';
import {
  createClearRangeCommand,
  createMoveRangeCommand,
  createPasteRangeCommand,
} from '@/spreadsheet/commands/rangeCommand.js';
import {
  createCellShiftCommand,
  createDeleteColumnsCommand,
  createDeleteRowsCommand,
  createInsertColumnsCommand,
  createInsertRowsCommand,
} from '@/spreadsheet/commands/structureCommand.js';
import { buildContextMenu } from '@/spreadsheet/interaction/contextMenu.js';
import GridContextMenu from '@/components/grid/GridContextMenu.vue';
import GridDimensionDialog from '@/components/grid/GridDimensionDialog.vue';
import {
  MAX_PASTE_CELLS,
  MAX_PASTE_CHARS,
  parseTsv,
  serializeRangeToTsv,
} from '@/spreadsheet/clipboard/tsv.js';
import {
  autoScrollDelta,
  clampScroll,
  computeViewport,
  createScrollMapping,
  logicalToPhysical,
  physicalToLogical,
  scrollToCell,
} from '@/spreadsheet/viewport/viewport.js';

const props = defineProps({
  rowCount: { type: Number, default: 1048576 },
  columnCount: { type: Number, default: 16384 },
});

const emit = defineEmits(['active-change', 'active-style-change', 'history-change', 'stats-change']);

const layout = createGridLayout({
  rowCount: props.rowCount,
  columnCount: props.columnCount,
});

// Chromium 的元素高度上限按设备像素计算；按 devicePixelRatio 折算出 CSS 上限并预留余量。
const MAX_SAFE_CONTENT_HEIGHT = Math.max(
  2_000_000,
  33_000_000 / (window.devicePixelRatio || 1),
);

const shellRef = ref(null);
const canvasRef = ref(null);
const scrollerRef = ref(null);
const editorRef = ref(null);

const selection = ref(createSelection({ row: 0, col: 0 }));
const activeCell = computed(() => selectionActiveCell(selection.value));
const editing = ref(null);
const editorStyle = ref({});
const notice = ref('');

const cellStore = new SparseCellStore();
const styleStore = new SparseStyleStore();
const commandContext = { store: cellStore, styleStore, layout };
const commands = createCommandManager({
  onApplied: (result) => {
    mutationVersion += 1;
    const layoutCommand =
      result?.layoutChanged ||
      /^(HIDE_|SHOW_|RESIZE_|INSERT_|DELETE_)/.test(result?.undone ?? '');
    if (layoutCommand) {
      afterLayoutChange();
    }
    if (!suppressCutCancel && cutRange.value) {
      degradeCut();
    }
    if (autoRows.size > 0) {
      scheduleAutoHeights(false);
    }
    scheduleDraw();
    emitActiveStyle();
    emitActiveInfo();
    emitHistory();
    scheduleStats();
  },
});
const renderer = createGridRenderer();

const MAX_STYLE_CELLS = 100_000;
const layoutVersion = ref(0);
const cutRange = ref(null);
const contextMenu = ref({ open: false, x: 0, y: 0, kind: 'cell', groups: [] });
const dimensionDialog = ref({ open: false, type: 'row', value: 24, title: '' });

let clipboard = null;
let mutationVersion = 0;
let suppressCutCancel = false;
const autoRows = new Set();
const measureContext = document.createElement('canvas').getContext('2d');
let autoHeightFrame = 0;

let editorText = '';
let composing = false;
let dragging = false;
let headerDrag = null;
let resizeState = null;
let dragPointer = null;
let dragFrame = 0;
let noticeTimer = 0;

function selectionLabel() {
  const current = selection.value;
  if (current.mode === 'rows') {
    const start = Math.min(current.anchorRow, current.focusRow) + 1;
    const end = Math.max(current.anchorRow, current.focusRow) + 1;
    return `${start}:${end}`;
  }
  if (current.mode === 'columns') {
    const start = columnIndexToLabel(Math.min(current.anchorCol, current.focusCol));
    const end = columnIndexToLabel(Math.max(current.anchorCol, current.focusCol));
    return `${start}:${end}`;
  }
  if (current.mode === 'all') {
    return '全部';
  }
  const range = selectionRange(current, layout);
  if (range.startRow === range.endRow && range.startCol === range.endCol) {
    return toA1(range.startRow, range.startCol);
  }
  return `${toA1(range.startRow, range.startCol)}:${toA1(range.endRow, range.endCol)}`;
}

function buildActiveInfo() {
  const current = selection.value;
  const range = selectionRange(current, layout);
  const single =
    current.mode === 'cells' &&
    current.anchor.row === current.focus.row &&
    current.anchor.col === current.focus.col;
  const cell = single ? cellStore.get(activeCell.value.row, activeCell.value.col) : undefined;
  const style = single ? styleStore.resolve(activeCell.value.row, activeCell.value.col) : null;

  return {
    address: selectionLabel(),
    mode: current.mode,
    selectionKind: single ? 'single-cell' : current.mode === 'cells' ? 'range' : current.mode,
    // 对外范围使用半开区间，endRow/endCol 不包含终点。
    range: {
      startRow: range.startRow,
      endRow: range.endRow + 1,
      startCol: range.startCol,
      endCol: range.endCol + 1,
    },
    activeCell: { ...activeCell.value },
    rawInput: single ? (cell?.rawInput ?? '') : null,
    displayText: single ? formatCellText(cell, style) : null,
    valueType: single ? (cell?.valueType ?? null) : null,
    editable: single,
  };
}

function emitActiveInfo() {
  emit('active-change', buildActiveInfo());
}

function emitHistory() {
  emit('history-change', { canUndo: commands.canUndo, canRedo: commands.canRedo });
}

function computeSelectionStats() {
  const range = selectionRange(selection.value, layout);
  const rows = range.endRow - range.startRow + 1;
  const columns = range.endCol - range.startCol + 1;
  let count = 0;
  let numericCount = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;

  for (const { cell } of cellStore.entriesInRange(range)) {
    if (cell.rawInput === '') {
      continue;
    }
    count += 1;
    const value = parseNumericValue(cell.rawInput);
    if (value === null) {
      continue;
    }
    numericCount += 1;
    sum += value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  return {
    rows,
    columns,
    single: rows === 1 && columns === 1,
    count,
    numericCount,
    sum: numericCount > 0 ? sum : null,
    average: numericCount > 0 ? sum / numericCount : null,
    min: numericCount > 0 ? min : null,
    max: numericCount > 0 ? max : null,
  };
}

function scheduleStats() {
  emit('stats-change', computeSelectionStats());
}

watch(
  selection,
  () => {
    scheduleStats();
  },
);

watch(
  selection,
  () => {
    emitActiveInfo();
    emitActiveStyle();
  },
  { immediate: true },
);

const spacerStyle = computed(() => {
  void layoutVersion.value;
  return {
    // 宽度加上表头，使滚动上限能把最后一列完整滚入正文区。
    width: `${layout.totalWidth + layout.headerWidth}px`,
    // 高度受浏览器上限约束，超出部分由纵向滚动映射承担。
    height: `${Math.min(layout.totalHeight, MAX_SAFE_CONTENT_HEIGHT) + layout.headerHeight}px`,
  };
});

const state = {
  scrollLeft: 0,
  scrollTop: 0,
  width: 0,
  height: 0,
  verticalMapping: {
    logicalMax: 0,
    physicalMax: 0,
    scale: 0,
    physicalContent: 0,
  },
  viewport: {
    firstRow: 0,
    lastRow: -1,
    firstCol: 0,
    lastCol: -1,
    visibleRows: 0,
    visibleColumns: 0,
  },
};

let resizeObserver;
let frameHandle = 0;

function showNotice(message) {
  notice.value = message;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    notice.value = '';
  }, 2400);
}

function refreshViewport() {
  state.viewport = computeViewport({
    scrollLeft: state.scrollLeft,
    scrollTop: state.scrollTop,
    viewportWidth: state.width,
    viewportHeight: state.height,
    layout,
  });
}

function drawFrame() {
  frameHandle = 0;
  const canvas = canvasRef.value;
  if (!canvas || state.width === 0 || state.height === 0) {
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  const pixelWidth = Math.max(1, Math.round(state.width * dpr));
  const pixelHeight = Math.max(1, Math.round(state.height * dpr));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderer.draw(ctx, {
    layout,
    viewport: state.viewport,
    scrollLeft: state.scrollLeft,
    scrollTop: state.scrollTop,
    activeCell: activeCell.value,
    selection: {
      mode: selection.value.mode,
      ...selectionRange(selection.value, layout),
    },
    cutRange: cutRange.value,
    getCell: (row, col) => cellStore.get(row, col),
    getStyle: (row, col) => styleStore.resolve(row, col),
    width: state.width,
    height: state.height,
  });
}

function scheduleDraw() {
  if (frameHandle !== 0) {
    return;
  }
  frameHandle = window.requestAnimationFrame(drawFrame);
}

function syncScroll(left, top) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  const targetLeft = Math.max(0, left);
  const targetTop = Math.min(Math.max(0, top), state.verticalMapping.logicalMax);
  if (scroller.scrollLeft !== targetLeft) {
    scroller.scrollLeft = targetLeft;
  }
  const physicalTop = logicalToPhysical(state.verticalMapping, targetTop);
  if (scroller.scrollTop !== physicalTop) {
    scroller.scrollTop = physicalTop;
  }
  state.scrollLeft = targetLeft;
  state.scrollTop = targetTop;
  refreshViewport();
  scheduleDraw();
}

function handleScroll() {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  if (editing.value) {
    commitEdit();
  }
  state.scrollLeft = scroller.scrollLeft;
  state.scrollTop = physicalToLogical(state.verticalMapping, scroller.scrollTop);
  refreshViewport();
  scheduleDraw();
}

function cellAt(clientX, clientY) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return null;
  }
  const rect = scroller.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  if (x < layout.headerWidth || y < layout.headerHeight) {
    return null;
  }
  const logicalLeft = scroller.scrollLeft;
  const logicalTop = physicalToLogical(state.verticalMapping, scroller.scrollTop);
  return layout.hitTest(
    x - layout.headerWidth + logicalLeft,
    y - layout.headerHeight + logicalTop,
  );
}

function handlePointerDown(event) {
  if (event.button !== 0) {
    return;
  }
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  scroller.focus({ preventScroll: true });
  if (editing.value) {
    commitEdit();
  }
  const resizeTarget = findResizeTarget(event.clientX, event.clientY);
  if (resizeTarget) {
    startResize(resizeTarget);
    return;
  }

  const scrollerRect = scroller.getBoundingClientRect();
  const localX = event.clientX - scrollerRect.left;
  const localY = event.clientY - scrollerRect.top;

  if (localX < layout.headerWidth && localY < layout.headerHeight) {
    selection.value = createAllSelection();
    headerDrag = null;
    scheduleDraw();
    return;
  }

  if (localY < layout.headerHeight && localX >= layout.headerWidth) {
    const col = columnIndexAtPointer(event.clientX);
    if (col < 0) {
      return;
    }
    selection.value = event.shiftKey
      ? extendColumnSelection(selection.value, col)
      : createColumnSelection(col);
    headerDrag = 'columns';
    dragging = true;
    dragPointer = { x: event.clientX, y: event.clientY };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });
    scheduleDraw();
    return;
  }

  if (localX < layout.headerWidth && localY >= layout.headerHeight) {
    const row = rowIndexAtPointer(event.clientY);
    if (row < 0) {
      return;
    }
    selection.value = event.shiftKey
      ? extendRowSelection(selection.value, row)
      : createRowSelection(row);
    headerDrag = 'rows';
    dragging = true;
    dragPointer = { x: event.clientX, y: event.clientY };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });
    scheduleDraw();
    return;
  }

  headerDrag = null;
  const cell = cellAt(event.clientX, event.clientY);
  if (!cell) {
    return;
  }
  selection.value = event.shiftKey
    ? extendSelection(selection.value, cell)
    : createSelection(cell);
  dragging = true;
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp, { once: true });
  scheduleDraw();
}

function cellAtClamped(clientX, clientY) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return null;
  }
  const rect = scroller.getBoundingClientRect();
  const logicalLeft = scroller.scrollLeft;
  const logicalTop = physicalToLogical(state.verticalMapping, scroller.scrollTop);
  const contentX = Math.min(
    Math.max(0, clientX - rect.left - layout.headerWidth + logicalLeft),
    layout.totalWidth - 1,
  );
  const contentY = Math.min(
    Math.max(0, clientY - rect.top - layout.headerHeight + logicalTop),
    layout.totalHeight - 1,
  );
  return layout.hitTest(contentX, contentY);
}

function columnIndexAtPointer(clientX) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return -1;
  }
  const rect = scroller.getBoundingClientRect();
  const contentX = Math.min(
    Math.max(0, clientX - rect.left - layout.headerWidth + state.scrollLeft),
    layout.totalWidth - 1,
  );
  return layout.columnAt(contentX);
}

function rowIndexAtPointer(clientY) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return -1;
  }
  const rect = scroller.getBoundingClientRect();
  const contentY = Math.min(
    Math.max(0, clientY - rect.top - layout.headerHeight + state.scrollTop),
    layout.totalHeight - 1,
  );
  return layout.rowAt(contentY);
}

function extendSelectionToPointer() {
  if (!dragPointer) {
    return;
  }
  if (headerDrag === 'columns') {
    const col = columnIndexAtPointer(dragPointer.x);
    if (col >= 0) {
      selection.value = extendColumnSelection(selection.value, col);
      scheduleDraw();
    }
    return;
  }
  if (headerDrag === 'rows') {
    const row = rowIndexAtPointer(dragPointer.y);
    if (row >= 0) {
      selection.value = extendRowSelection(selection.value, row);
      scheduleDraw();
    }
    return;
  }
  const cell = cellAtClamped(dragPointer.x, dragPointer.y);
  if (!cell) {
    return;
  }
  selection.value = extendSelection(selection.value, cell);
  scheduleDraw();
}

function autoScrollStep() {
  dragFrame = 0;
  const scroller = scrollerRef.value;
  if (!dragging || !dragPointer || !scroller) {
    return;
  }
  const rect = scroller.getBoundingClientRect();
  const { dx, dy } = autoScrollDelta({
    pointerX: dragPointer.x,
    pointerY: dragPointer.y,
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
  });
  if (dx !== 0 || dy !== 0) {
    const bodyWidth = Math.max(0, state.width - layout.headerWidth);
    const nextLeft = Math.min(
      Math.max(0, state.scrollLeft + dx),
      Math.max(0, layout.totalWidth - bodyWidth),
    );
    const nextTop = Math.min(
      Math.max(0, state.scrollTop + dy * (state.verticalMapping.scale || 1)),
      state.verticalMapping.logicalMax,
    );
    if (nextLeft !== state.scrollLeft || nextTop !== state.scrollTop) {
      syncScroll(nextLeft, nextTop);
      extendSelectionToPointer();
    }
  }
  if (dragging) {
    dragFrame = window.requestAnimationFrame(autoScrollStep);
  }
}

function handlePointerMove(event) {
  if (!dragging) {
    return;
  }
  dragPointer = { x: event.clientX, y: event.clientY };
  extendSelectionToPointer();
  if (dragFrame === 0) {
    dragFrame = window.requestAnimationFrame(autoScrollStep);
  }
}

function handlePointerUp() {
  dragging = false;
  headerDrag = null;
  dragPointer = null;
  if (dragFrame !== 0) {
    window.cancelAnimationFrame(dragFrame);
    dragFrame = 0;
  }
  window.removeEventListener('pointermove', handlePointerMove);
}

function findResizeTarget(clientX, clientY) {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return null;
  }
  const rect = scroller.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const threshold = 5;

  if (y < layout.headerHeight && x >= layout.headerWidth) {
    const contentX = x - layout.headerWidth + state.scrollLeft;
    for (let col = state.viewport.firstCol; col <= state.viewport.lastCol; col += 1) {
      const right = layout.columnX(col) + layout.columnWidthOf(col);
      if (Math.abs(contentX - right) <= threshold) {
        return {
          type: 'column',
          index: col,
          startSize: layout.columnWidthOf(col),
          startCoord: clientX,
        };
      }
    }
    return null;
  }

  if (x < layout.headerWidth && y >= layout.headerHeight) {
    const contentY = y - layout.headerHeight + state.scrollTop;
    for (let row = state.viewport.firstRow; row <= state.viewport.lastRow; row += 1) {
      const bottom = layout.rowY(row) + layout.rowHeightOf(row);
      if (Math.abs(contentY - bottom) <= threshold) {
        return {
          type: 'row',
          index: row,
          startSize: layout.rowHeightOf(row),
          startCoord: clientY,
        };
      }
    }
  }
  return null;
}

function startResize(target) {
  resizeState = target;
  window.addEventListener('pointermove', handleResizeMove);
  window.addEventListener('pointerup', endResize, { once: true });
}

function handleResizeMove(event) {
  if (!resizeState) {
    return;
  }
  const delta =
    resizeState.type === 'column'
      ? event.clientX - resizeState.startCoord
      : event.clientY - resizeState.startCoord;
  const nextSize = Math.min(1000, Math.max(12, Math.round(resizeState.startSize + delta)));
  if (resizeState.type === 'column') {
    layout.setColumnWidth(resizeState.index, nextSize);
  } else {
    layout.setRowHeight(resizeState.index, nextSize);
  }
  layoutVersion.value += 1;
  refreshViewport();
  positionEditor();
  scheduleDraw();
}

function endResize() {
  if (!resizeState) {
    return;
  }
  const finished = resizeState;
  const finalSize =
    finished.type === 'column'
      ? layout.columnSizeOf(finished.index)
      : layout.rowSizeOf(finished.index);
  resizeState = null;
  window.removeEventListener('pointermove', handleResizeMove);
  if (finished.type === 'row') {
    autoRows.delete(finished.index);
  }
  if (finalSize !== finished.startSize) {
    const command =
      finished.type === 'column'
        ? createResizeColumnsCommand({
            columns: [finished.index],
            size: finalSize,
            beforeSizes: [finished.startSize],
          })
        : createResizeRowsCommand({
            rows: [finished.index],
            size: finalSize,
            beforeSizes: [finished.startSize],
          });
    commands.execute(command, commandContext);
    return;
  }
  handleResize();
}

function handleHoverMove(event) {
  if (resizeState || dragging) {
    return;
  }
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  const target = findResizeTarget(event.clientX, event.clientY);
  scroller.style.cursor = target ? (target.type === 'column' ? 'col-resize' : 'row-resize') : '';
}

function afterLayoutChange() {
  layoutVersion.value += 1;
  handleResize();
}

function scheduleAutoHeights(force = false) {
  if (!force && autoRows.size === 0) {
    return;
  }
  if (autoHeightFrame !== 0) {
    return;
  }
  autoHeightFrame = window.requestAnimationFrame(() => {
    autoHeightFrame = 0;
    recalculateAutoHeights();
  });
}

function recalculateAutoHeights() {
  if (!measureContext) {
    return;
  }
  const range = {
    startRow: 0,
    startCol: 0,
    endRow: layout.rowCount - 1,
    endCol: layout.columnCount - 1,
  };
  const needed = new Map();
  for (const { row, col, cell } of cellStore.entriesInRange(range)) {
    if (layout.isRowHidden(row)) {
      continue;
    }
    const width = layout.columnWidthOf(col);
    if (width <= 0) {
      continue;
    }
    const style = styleStore.resolve(row, col);
    if (!style.wrapText) {
      continue;
    }
    const text = formatCellText(cell, style);
    if (text === '') {
      continue;
    }
    measureContext.font = fontString(style);
    const lines = wrapTextLines(text, Math.max(0, width - 12), (value) =>
      measureContext.measureText(value),
    );
    const height = Math.max(
      layout.rowHeight,
      Math.ceil(lines.length * style.fontSize * 1.25 + 4),
    );
    needed.set(row, Math.max(needed.get(row) ?? 0, height));
  }

  let changed = false;
  for (const [row, height] of needed) {
    if (layout.rowSizeOf(row) !== height) {
      layout.setRowHeight(row, height);
      changed = true;
    }
    autoRows.add(row);
  }
  for (const row of [...autoRows]) {
    if (needed.has(row) || layout.isRowHidden(row)) {
      continue;
    }
    layout.resetRowHeight(row);
    autoRows.delete(row);
    changed = true;
  }
  if (changed) {
    layoutVersion.value += 1;
    refreshViewport();
    scheduleDraw();
  }
}

function rangeRows(range) {
  const rows = [];
  for (let row = range.startRow; row <= range.endRow; row += 1) {
    rows.push(row);
  }
  return rows;
}

function rangeColumns(range) {
  const columns = [];
  for (let col = range.startCol; col <= range.endCol; col += 1) {
    columns.push(col);
  }
  return columns;
}

function hideSelectedRows() {
  const range = selectionRange(selection.value, layout);
  const count = range.endRow - range.startRow + 1;
  if (count > 2000) {
    showNotice('选区行数过多，暂不支持批量隐藏');
    return;
  }
  commands.execute(createHideRowsCommand({ rows: rangeRows(range) }), commandContext);
}

function hideSelectedColumns() {
  const range = selectionRange(selection.value, layout);
  const count = range.endCol - range.startCol + 1;
  if (count > 200) {
    showNotice('选区列数过多，暂不支持批量隐藏');
    return;
  }
  commands.execute(createHideColumnsCommand({ columns: rangeColumns(range) }), commandContext);
}

function showSelectedRows() {
  const range = selectionRange(selection.value, layout);
  const rows = [];
  for (let row = range.startRow; row <= range.endRow; row += 1) {
    if (layout.isRowHidden(row)) {
      rows.push(row);
    }
  }
  if (rows.length === 0) {
    return;
  }
  if (rows.length > 2000) {
    showNotice('选区行数过多，暂不支持批量显示');
    return;
  }
  commands.execute(createShowRowsCommand({ rows }), commandContext);
}

function showSelectedColumns() {
  const range = selectionRange(selection.value, layout);
  const columns = [];
  for (let col = range.startCol; col <= range.endCol; col += 1) {
    if (layout.isColumnHidden(col)) {
      columns.push(col);
    }
  }
  if (columns.length === 0) {
    return;
  }
  if (columns.length > 200) {
    showNotice('选区列数过多，暂不支持批量显示');
    return;
  }
  commands.execute(createShowColumnsCommand({ columns }), commandContext);
}

function selectionContainsCell(cell) {
  if (selection.value.mode !== 'cells') {
    return false;
  }
  const range = selectionRange(selection.value, layout);
  return (
    cell.row >= range.startRow &&
    cell.row <= range.endRow &&
    cell.col >= range.startCol &&
    cell.col <= range.endCol
  );
}

function selectionContainsColumn(col) {
  if (selection.value.mode !== 'columns') {
    return false;
  }
  const start = Math.min(selection.value.anchorCol, selection.value.focusCol);
  const end = Math.max(selection.value.anchorCol, selection.value.focusCol);
  return col >= start && col <= end;
}

function selectionContainsRow(row) {
  if (selection.value.mode !== 'rows') {
    return false;
  }
  const start = Math.min(selection.value.anchorRow, selection.value.focusRow);
  const end = Math.max(selection.value.anchorRow, selection.value.focusRow);
  return row >= start && row <= end;
}

function selectedRowsAllHidden() {
  const range = selectionRange(selection.value, layout);
  for (let row = range.startRow; row <= range.endRow; row += 1) {
    if (!layout.isRowHidden(row)) {
      return false;
    }
  }
  return true;
}

function selectedColumnsAllHidden() {
  const range = selectionRange(selection.value, layout);
  for (let col = range.startCol; col <= range.endCol; col += 1) {
    if (!layout.isColumnHidden(col)) {
      return false;
    }
  }
  return true;
}

function canCopySelection() {
  const range = selectionRange(selection.value, layout);
  let count = 0;
  for (const entry of cellStore.entriesInRange(range)) {
    void entry;
    count += 1;
    if (count > MAX_PASTE_CELLS) {
      return false;
    }
  }
  return true;
}

function openContextMenu(kind, x, y) {
  const canPaste = Boolean(clipboard) || Boolean(navigator.clipboard?.readText);
  const canCopy = canCopySelection();
  const hideDisabled =
    kind === 'row' ? selectedRowsAllHidden() : kind === 'column' ? selectedColumnsAllHidden() : false;
  contextMenu.value = {
    open: true,
    x,
    y,
    kind,
    groups: buildContextMenu(kind, { canPaste, canCopy, hideDisabled }).groups,
  };
}

function handleContextMenu(event) {
  event.preventDefault();
  if (editing.value) {
    commitEdit();
  }
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  const rect = scroller.getBoundingClientRect();
  const localX = event.clientX - rect.left;
  const localY = event.clientY - rect.top;
  if (localX < layout.headerWidth && localY < layout.headerHeight) {
    return;
  }

  if (localY < layout.headerHeight && localX >= layout.headerWidth) {
    const col = columnIndexAtPointer(event.clientX);
    if (col < 0) {
      return;
    }
    if (!selectionContainsColumn(col)) {
      selection.value = createColumnSelection(col);
    }
    openContextMenu('column', event.clientX, event.clientY);
    return;
  }

  if (localX < layout.headerWidth && localY >= layout.headerHeight) {
    const row = rowIndexAtPointer(event.clientY);
    if (row < 0) {
      return;
    }
    if (!selectionContainsRow(row)) {
      selection.value = createRowSelection(row);
    }
    openContextMenu('row', event.clientX, event.clientY);
    return;
  }

  const cell = cellAt(event.clientX, event.clientY);
  if (!cell) {
    return;
  }
  if (!selectionContainsCell(cell)) {
    selection.value = createSelection(cell);
  }
  openContextMenu('cell', event.clientX, event.clientY);
}

function openActiveContextMenu() {
  const scroller = scrollerRef.value;
  if (!scroller) {
    return;
  }
  const { row, col } = activeCell.value;
  const rect = scroller.getBoundingClientRect();
  const cellRect = cellScreenRect({
    layout,
    scrollLeft: state.scrollLeft,
    scrollTop: state.scrollTop,
    row,
    col,
  });
  openContextMenu(
    'cell',
    rect.left + cellRect.left + Math.min(24, cellRect.width),
    rect.top + cellRect.top + cellRect.height,
  );
}

function closeContextMenu() {
  contextMenu.value = { ...contextMenu.value, open: false };
  focusScroller();
}

function openDimensionDialog(type) {
  const range = selectionRange(selection.value, layout);
  const index = type === 'row' ? range.startRow : range.startCol;
  dimensionDialog.value = {
    open: true,
    type,
    value: type === 'row' ? layout.rowSizeOf(index) : layout.columnSizeOf(index),
    title: type === 'row' ? '调整行高' : '调整列宽',
  };
}

function handleDimensionConfirm(size) {
  const dialog = dimensionDialog.value;
  const range = selectionRange(selection.value, layout);
  const count = dialog.type === 'row' ? range.endRow - range.startRow + 1 : range.endCol - range.startCol + 1;
  if (count > 1000) {
    showNotice('选区过大，暂不支持一次性调整尺寸');
    dimensionDialog.value = { ...dialog, open: false };
    return;
  }
  if (dialog.type === 'row') {
    for (let row = range.startRow; row <= range.endRow; row += 1) {
      autoRows.delete(row);
    }
    commands.execute(
      createResizeRowsCommand({ rows: rangeRows(range), size }),
      commandContext,
    );
  } else {
    commands.execute(
      createResizeColumnsCommand({ columns: rangeColumns(range), size }),
      commandContext,
    );
  }
  dimensionDialog.value = { ...dialog, open: false };
}

function executeStructure(command, nextSelection) {
  try {
    commands.execute(command, commandContext);
    if (nextSelection) {
      selection.value = nextSelection;
    }
    scheduleDraw();
  } catch (error) {
    showNotice(error instanceof RangeError ? error.message : '结构操作失败');
  }
}

function insertRowsAt(startRow, count) {
  const endRow = Math.min(layout.rowCount - 1, startRow + count - 1);
  executeStructure(
    createInsertRowsCommand({ start: startRow, count, rowLimit: layout.rowCount }),
    endRow >= startRow
      ? { mode: 'rows', anchorRow: startRow, focusRow: endRow }
      : createRowSelection(Math.max(0, startRow - 1)),
  );
}

function deleteRowsAt(startRow, count) {
  executeStructure(
    createDeleteRowsCommand({ start: startRow, count, rowLimit: layout.rowCount }),
    createRowSelection(Math.min(startRow, layout.rowCount - 1)),
  );
}

function insertColumnsAt(startCol, count) {
  const endCol = Math.min(layout.columnCount - 1, startCol + count - 1);
  executeStructure(
    createInsertColumnsCommand({ start: startCol, count, columnLimit: layout.columnCount }),
    endCol >= startCol
      ? { mode: 'columns', anchorCol: startCol, focusCol: endCol }
      : createColumnSelection(Math.max(0, startCol - 1)),
  );
}

function deleteColumnsAt(startCol, count) {
  executeStructure(
    createDeleteColumnsCommand({ start: startCol, count, columnLimit: layout.columnCount }),
    createColumnSelection(Math.min(startCol, layout.columnCount - 1)),
  );
}

function insertSelectedRows() {
  const range = selectionRange(selection.value, layout);
  insertRowsAt(range.startRow, range.endRow - range.startRow + 1);
}

function deleteSelectedRows() {
  const range = selectionRange(selection.value, layout);
  deleteRowsAt(range.startRow, range.endRow - range.startRow + 1);
}

function insertSelectedColumns() {
  const range = selectionRange(selection.value, layout);
  insertColumnsAt(range.startCol, range.endCol - range.startCol + 1);
}

function deleteSelectedColumns() {
  const range = selectionRange(selection.value, layout);
  deleteColumnsAt(range.startCol, range.endCol - range.startCol + 1);
}

function shiftSelectedCells(direction, mode) {
  const range = selectionRange(selection.value, layout);
  const rowCount = range.endRow - range.startRow + 1;
  const columnCount = range.endCol - range.startCol + 1;
  const command = createCellShiftCommand({
    range,
    direction,
    mode,
    rowLimit: layout.rowCount,
    columnLimit: layout.columnCount,
  });

  let nextSelection;
  if (mode === 'delete') {
    nextSelection = createSelection({ row: range.startRow, col: range.startCol });
  } else if (direction === 'right') {
    nextSelection = {
      mode: 'cells',
      anchor: { row: range.startRow, col: range.startCol },
      focus: { row: range.endRow, col: range.startCol + columnCount - 1 },
    };
  } else {
    nextSelection = {
      mode: 'cells',
      anchor: { row: range.startRow, col: range.startCol },
      focus: { row: range.startRow + rowCount - 1, col: range.endCol },
    };
  }
  executeStructure(command, nextSelection);
}

function handleContextMenuSelect(id) {
  const x = contextMenu.value.x;
  const y = contextMenu.value.y;
  closeContextMenu();
  if (id === 'insert' || id === 'delete') {
    openContextMenu(id === 'insert' ? 'insert-cell' : 'delete-cell', x, y);
    return;
  }
  switch (id) {
    case 'cut':
      cutSelection();
      break;
    case 'copy':
      copySelection('copy');
      break;
    case 'paste':
      void pasteFromMenu();
      break;
    case 'clear':
    case 'clear-row':
    case 'clear-column':
      clearSelection();
      break;
    case 'hide-row':
      hideSelectedRows();
      break;
    case 'hide-column':
      hideSelectedColumns();
      break;
    case 'resize-row':
      openDimensionDialog('row');
      break;
    case 'resize-column':
      openDimensionDialog('column');
      break;
    case 'insert-row':
      insertSelectedRows();
      break;
    case 'delete-row':
      deleteSelectedRows();
      break;
    case 'insert-column':
      insertSelectedColumns();
      break;
    case 'delete-column':
      deleteSelectedColumns();
      break;
    case 'insert-right':
      shiftSelectedCells('right', 'insert');
      break;
    case 'insert-down':
      shiftSelectedCells('down', 'insert');
      break;
    case 'insert-rows':
      insertSelectedRows();
      break;
    case 'insert-columns':
      insertSelectedColumns();
      break;
    case 'delete-left':
      shiftSelectedCells('left', 'delete');
      break;
    case 'delete-up':
      shiftSelectedCells('up', 'delete');
      break;
    case 'delete-rows':
      deleteSelectedRows();
      break;
    case 'delete-columns':
      deleteSelectedColumns();
      break;
    default:
      break;
  }
}

function handleDoubleClick(event) {
  const cell = cellAt(event.clientX, event.clientY);
  if (!cell) {
    return;
  }
  selection.value = createSelection(cell);
  startEdit(cell.row, cell.col);
}

function focusScroller() {
  nextTick(() => {
    scrollerRef.value?.focus({ preventScroll: true });
  });
}

function positionEditor() {
  if (!editing.value) {
    return;
  }
  const rect = cellScreenRect({
    layout,
    scrollLeft: state.scrollLeft,
    scrollTop: state.scrollTop,
    row: editing.value.row,
    col: editing.value.col,
  });
  editorStyle.value = {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}

function startEdit(row, col, initialValue) {
  const existing = cellStore.get(row, col)?.rawInput ?? '';
  editorText = initialValue ?? existing;
  selection.value = createSelection({ row, col });
  editing.value = { row, col, initialValue: editorText };
  positionEditor();
  scheduleDraw();
  nextTick(() => {
    const input = editorRef.value;
    if (!input) {
      return;
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  });
}

function commitEdit() {
  const session = editing.value;
  if (!session) {
    return null;
  }
  editing.value = null;
  const current = cellStore.get(session.row, session.col)?.rawInput ?? '';
  if (editorText !== current) {
    commands.execute(
      createSetCellCommand({ row: session.row, col: session.col, input: editorText }),
      commandContext,
    );
  }
  scheduleDraw();
  focusScroller();
  return session;
}

function cancelEdit() {
  editing.value = null;
  scheduleDraw();
  focusScroller();
}

function handleEditorInput(event) {
  editorText = event.target.value;
}

function handleEditorKeyDown(event) {
  if (event.isComposing || composing) {
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const session = commitEdit();
    if (session) {
      moveActive(1, 0);
    }
    return;
  }
  if (event.key === 'Tab') {
    event.preventDefault();
    const session = commitEdit();
    if (session) {
      moveActive(0, event.shiftKey ? -1 : 1);
    }
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    cancelEdit();
  }
}

function handleCompositionStart() {
  composing = true;
}

function handleCompositionEnd() {
  composing = false;
}

function ensureVisible(cell) {
  const target = scrollToCell({
    row: cell.row,
    col: cell.col,
    scrollLeft: state.scrollLeft,
    scrollTop: state.scrollTop,
    layout,
    viewportWidth: state.width,
    viewportHeight: state.height,
  });
  syncScroll(target.scrollLeft, target.scrollTop);
}

function moveActive(deltaRow, deltaCol, extend = false) {
  const next = moveActiveCell(activeCell.value, deltaRow, deltaCol, layout);
  selection.value = extend ? extendSelection(selection.value, next) : createSelection(next);
  ensureVisible(next);
  scheduleDraw();
}

function selectAddress(input) {
  const next = parseSelectionReference(input, {
    rowCount: layout.rowCount,
    columnCount: layout.columnCount,
  });
  if (!next) {
    return false;
  }
  selection.value = next;
  ensureVisible(selectionActiveCell(next));
  scheduleDraw();
  return true;
}

function buildClipboardPayload(mode) {
  const range = selectionRange(selection.value, layout);
  const rowCount = range.endRow - range.startRow + 1;
  const columnCount = range.endCol - range.startCol + 1;
  const cells = [];
  for (const { row, col, cell } of cellStore.entriesInRange(range)) {
    cells.push({
      rowOffset: row - range.startRow,
      colOffset: col - range.startCol,
      rawInput: cell.rawInput,
    });
  }
  if (cells.length > MAX_PASTE_CELLS) {
    showNotice('选区非空单元格过多，暂不支持一次性复制');
    return null;
  }
  return {
    mode,
    worksheetId: 'sheet-1',
    range: {
      startRow: range.startRow,
      startCol: range.startCol,
      endRow: range.endRow,
      endCol: range.endCol,
    },
    rowCount,
    columnCount,
    cells,
    sourceMutationVersion: mode === 'cut' ? mutationVersion : null,
    systemClipboardState: 'unknown',
  };
}

function writeSystemClipboard(payload) {
  if (!navigator.clipboard?.writeText) {
    payload.systemClipboardState = 'failed';
    return;
  }
  if (payload.rowCount * payload.columnCount > MAX_PASTE_CELLS) {
    payload.systemClipboardState = 'failed';
    showNotice('该范围仅支持在当前工作表内部粘贴');
    return;
  }
  const text = serializeRangeToTsv({
    range: payload.range,
    getCell: (row, col) => cellStore.get(row, col),
  });
  if (text.length > MAX_PASTE_CHARS) {
    payload.systemClipboardState = 'failed';
    showNotice('该范围仅支持在当前工作表内部粘贴');
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => {
      if (clipboard === payload) {
        payload.systemClipboardState = 'written';
      }
    })
    .catch(() => {
      payload.systemClipboardState = 'failed';
    });
}

function copySelection(mode = 'copy') {
  const payload = buildClipboardPayload(mode);
  if (!payload) {
    return;
  }
  clipboard = payload;
  payload.systemClipboardState = navigator.clipboard?.writeText ? 'written' : 'failed';
  cutRange.value = mode === 'cut' ? { ...payload.range } : null;
  writeSystemClipboard(payload);
  scheduleDraw();
  const action = mode === 'cut' ? '剪切' : '复制';
  showNotice(`已${action} ${payload.rowCount} 行 × ${payload.columnCount} 列`);
}

function cutSelection() {
  copySelection('cut');
}

function degradeCut() {
  cutRange.value = null;
  if (clipboard?.mode === 'cut') {
    clipboard.mode = 'copy';
    clipboard.sourceMutationVersion = null;
  }
  scheduleDraw();
}

function handleWindowBlur() {
  if (clipboard?.mode === 'cut' || cutRange.value) {
    cutRange.value = null;
    if (clipboard) {
      clipboard.mode = 'copy';
      clipboard.sourceMutationVersion = null;
      clipboard.systemClipboardState = 'unknown';
    }
    scheduleDraw();
  }
}

function getPasteTarget(payload) {
  const { row, col } = activeCell.value;
  let startRow = row;
  let startCol = col;
  const current = selection.value;
  if (current.mode === 'cells' && !isSingleCellSelection(current)) {
    const range = selectionRange(current, layout);
    const targetRows = range.endRow - range.startRow + 1;
    const targetColumns = range.endCol - range.startCol + 1;
    if (targetRows !== payload.rowCount || targetColumns !== payload.columnCount) {
      showNotice('目标选区尺寸与剪贴板不一致');
      return null;
    }
    startRow = range.startRow;
    startCol = range.startCol;
  }
  const endRow = startRow + payload.rowCount - 1;
  const endCol = startCol + payload.columnCount - 1;
  if (endRow >= layout.rowCount || endCol >= layout.columnCount) {
    showNotice('粘贴范围超出工作表边界');
    return null;
  }
  return { startRow, endRow, startCol, endCol };
}

function pasteInternal() {
  const payload = clipboard;
  if (!payload) {
    return false;
  }
  const target = getPasteTarget(payload);
  if (!target) {
    return false;
  }
  const cells = payload.cells.map((entry) => ({
    row: target.startRow + entry.rowOffset,
    col: target.startCol + entry.colOffset,
    input: entry.rawInput,
  }));
  const validCut =
    payload.mode === 'cut' && payload.sourceMutationVersion === mutationVersion;

  if (validCut) {
    suppressCutCancel = true;
    try {
      commands.execute(
        createMoveRangeCommand({
          sourceRange: payload.range,
          targetRange: target,
          cells,
        }),
        commandContext,
      );
    } finally {
      suppressCutCancel = false;
    }
    clipboard = null;
    cutRange.value = null;
  } else {
    commands.execute(
      createPasteRangeCommand({ targetRange: target, cells }),
      commandContext,
    );
    if (payload.mode === 'cut') {
      degradeCut();
    }
  }

  selection.value = {
    mode: 'cells',
    anchor: { row: target.startRow, col: target.startCol },
    focus: { row: target.endRow, col: target.endCol },
  };
  scheduleDraw();
  showNotice(`已粘贴 ${payload.rowCount} 行 × ${payload.columnCount} 列`);
  return true;
}

function applyTsvPaste(text, startRow = activeCell.value.row, startCol = activeCell.value.col) {
  let rows;
  try {
    rows = parseTsv(text);
  } catch (error) {
    showNotice(
      error instanceof RangeError ? '粘贴内容超出单次限制（10 万单元格 / 5 MB）' : '粘贴内容格式无法解析',
    );
    return false;
  }
  if (rows.length === 0) {
    return false;
  }
  const columnCount = Math.max(...rows.map((fields) => fields.length));
  if (startRow + rows.length > layout.rowCount || startCol + columnCount > layout.columnCount) {
    showNotice('粘贴范围超出工作表边界');
    return false;
  }

  const cells = [];
  rows.forEach((fields, rowOffset) => {
    fields.forEach((input, colOffset) => {
      cells.push({ row: startRow + rowOffset, col: startCol + colOffset, input });
    });
  });
  commands.execute(createSetCellsBatchCommand({ cells }), commandContext);
  selection.value = {
    mode: 'cells',
    anchor: { row: startRow, col: startCol },
    focus: {
      row: startRow + rows.length - 1,
      col: startCol + columnCount - 1,
    },
  };
  scheduleDraw();
  showNotice(`已粘贴 ${rows.length} 行 × ${columnCount} 列`);
  return true;
}

function handlePaste(event) {
  if (clipboard?.mode === 'cut' && clipboard.sourceMutationVersion === mutationVersion) {
    event.preventDefault();
    pasteInternal();
    return;
  }
  const text = event.clipboardData?.getData('text/plain') ?? '';
  if (text !== '') {
    event.preventDefault();
    applyTsvPaste(text);
    return;
  }
  if (clipboard) {
    event.preventDefault();
    pasteInternal();
  }
}

async function pasteFromMenu() {
  if (clipboard?.mode === 'cut' && clipboard.sourceMutationVersion === mutationVersion) {
    pasteInternal();
    return;
  }
  if (clipboard && clipboard.systemClipboardState !== 'unknown') {
    pasteInternal();
    return;
  }
  if (navigator.clipboard?.readText) {
    try {
      const text = await navigator.clipboard.readText();
      if (text !== '') {
        applyTsvPaste(text);
        return;
      }
    } catch {
      // 读取失败时回退内部剪贴板。
    }
  }
  if (clipboard) {
    pasteInternal();
    return;
  }
  showNotice('剪贴板为空');
}

function clearSelection() {
  const range = selectionRange(selection.value, layout);
  commands.execute(createClearRangeCommand({ range }), commandContext);
}

function emitActiveStyle() {
  const cell = activeCell.value;
  emit('active-style-change', styleStore.resolve(cell.row, cell.col));
}

function selectionCellCount(range) {
  return (range.endRow - range.startRow + 1) * (range.endCol - range.startCol + 1);
}

function applyStyle(patch) {
  const mode = selection.value.mode;
  const range = selectionRange(selection.value, layout);

  if (mode === 'cells') {
    if (selectionCellCount(range) > MAX_STYLE_CELLS) {
      showNotice('选区过大，暂不支持一次性设置样式');
      return;
    }
    commands.execute(
      createSetRangeStyleCommand({ range, resolvePatch: () => patch }),
      commandContext,
    );
    scheduleAutoHeights(true);
    emitActiveStyle();
    return;
  }

  const isRows = mode === 'rows';
  const start = mode === 'all' ? 0 : isRows ? range.startRow : range.startCol;
  const end = mode === 'all' ? 0 : isRows ? range.endRow : range.endCol;
  const count = mode === 'all' ? 1 : end - start + 1;
  if (count > 1000) {
    showNotice('选区过大，暂不支持一次性设置样式');
    return;
  }
  commands.execute(
    createSetAreaStyleCommand({
      mode: mode === 'all' ? 'sheet' : isRows ? 'rows' : 'columns',
      start,
      end,
      resolvePatch: () => patch,
    }),
    commandContext,
  );
  scheduleAutoHeights(true);
  emitActiveStyle();
}

function applyBorder(mode) {
  const range = selectionRange(selection.value, layout);
  const borderPatch = (row, col) => {
    if (mode === 'none') {
      return { borders: { top: false, right: false, bottom: false, left: false } };
    }
    if (mode === 'all') {
      return { borders: { top: true, right: true, bottom: true, left: true } };
    }
    return {
      borders: {
        top: row === range.startRow,
        bottom: row === range.endRow,
        left: col === range.startCol,
        right: col === range.endCol,
      },
    };
  };

  if (selection.value.mode !== 'cells') {
    const cells = [...cellStore.entriesInRange(range)].map(({ row, col }) => ({ row, col }));
    if (cells.length === 0) {
      showNotice('选区内暂无可设置边框的单元格');
      return;
    }
    if (cells.length > MAX_STYLE_CELLS) {
      showNotice('选区过大，暂不支持一次性设置边框');
      return;
    }
    commands.execute(
      createSetCellsStyleCommand({ cells, resolvePatch: borderPatch }),
      commandContext,
    );
    emitActiveStyle();
    return;
  }

  if (selectionCellCount(range) > MAX_STYLE_CELLS) {
    showNotice('选区过大，暂不支持一次性设置边框');
    return;
  }
  commands.execute(
    createSetRangeStyleCommand({ range, resolvePatch: borderPatch }),
    commandContext,
  );
  emitActiveStyle();
}

function applyNumberFormat(numberFormat) {
  applyStyle({ numberFormat });
}

function isSafeNumericRaw(raw) {
  return isSafeNumericInput(raw);
}

function applyDecimals(delta) {
  const range = selectionRange(selection.value, layout);
  const entries = [];
  for (const entry of cellStore.entriesInRange(range)) {
    if (entry.cell.rawInput !== '') {
      entries.push(entry);
    }
  }
  if (entries.length === 0) {
    showNotice('选区内没有可转换的数值');
    return;
  }
  if (!entries.every((entry) => isSafeNumericRaw(entry.cell.rawInput))) {
    showNotice('仅支持数值单元格，且有效数字不超过 15 位');
    return;
  }

  const style = styleStore.resolve(activeCell.value.row, activeCell.value.col);
  const current = Number.isInteger(style.decimals)
    ? style.decimals
    : style.numberFormat === 'percent'
      ? 0
      : 2;
  const next = Math.min(6, Math.max(0, current + delta));
  applyStyle({ numberFormat: 'number', decimals: next });
}

function commitActiveEdit() {
  if (!editing.value) {
    return true;
  }
  commitEdit();
  return true;
}

function applyInput(text) {
  if (editing.value) {
    commitEdit();
  }
  const current = selection.value;
  const single =
    current.mode === 'cells' &&
    current.anchor.row === current.focus.row &&
    current.anchor.col === current.focus.col;
  if (!single) {
    return;
  }
  const input = typeof text === 'string' ? text : '';
  commands.execute(
    createSetCellCommand({
      row: activeCell.value.row,
      col: activeCell.value.col,
      input,
    }),
    commandContext,
  );
}

function focusGrid() {
  focusScroller();
}

function refreshActiveState() {
  handleResize();
  emitActiveInfo();
  emitActiveStyle();
  emitHistory();
  scheduleStats();
}

function cancelCut() {
  degradeCut();
}

defineExpose({
  applyStyle,
  applyBorder,
  applyNumberFormat,
  applyDecimals,
  applyInput,
  commitActiveEdit,
  moveActive,
  selectAddress,
  focusGrid,
  refreshActiveState,
  cancelCut,
  undo,
  redo,
  hideSelectedRows,
  hideSelectedColumns,
  showSelectedRows,
  showSelectedColumns,
});

function undo() {
  if (commands.undo(commandContext)) {
    scheduleDraw();
  }
}

function redo() {
  if (commands.redo(commandContext)) {
    scheduleDraw();
  }
}

function handleKeyDown(event) {
  const modifier = event.ctrlKey || event.metaKey;
  if (modifier && event.key.toLowerCase() === 'c') {
    event.preventDefault();
    copySelection('copy');
    return;
  }
  if (modifier && event.key.toLowerCase() === 'x') {
    event.preventDefault();
    cutSelection();
    return;
  }
  if (modifier && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) {
      redo();
    } else {
      undo();
    }
    return;
  }
  if (modifier && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    redo();
    return;
  }
  if (event.key === 'Enter' || event.key === 'F2') {
    event.preventDefault();
    startEdit(activeCell.value.row, activeCell.value.col);
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    clearSelection();
    return;
  }
  if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
    event.preventDefault();
    openActiveContextMenu();
    return;
  }
  if (event.key === 'Escape' && cutRange.value) {
    event.preventDefault();
    degradeCut();
    return;
  }
  if (event.key === 'Tab') {
    event.preventDefault();
    moveActive(0, event.shiftKey ? -1 : 1);
    return;
  }
  const delta = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  }[event.key];
  if (delta) {
    event.preventDefault();
    moveActive(delta[0], delta[1], event.shiftKey);
    return;
  }
  if (event.key.length === 1 && !modifier && !event.altKey) {
    event.preventDefault();
    startEdit(activeCell.value.row, activeCell.value.col, event.key);
  }
}

function handleResize() {
  const shell = shellRef.value;
  const scroller = scrollerRef.value;
  if (!shell) {
    return;
  }
  state.width = scroller ? scroller.clientWidth : shell.clientWidth;
  state.height = scroller ? scroller.clientHeight : shell.clientHeight;
  const canvas = canvasRef.value;
  if (canvas) {
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;
  }
  const clamped = clampScroll(state.scrollLeft, state.scrollTop, {
    layout,
    viewportWidth: state.width,
    viewportHeight: state.height,
  });
  state.verticalMapping = createScrollMapping({
    contentSize: layout.totalHeight,
    viewportSize: Math.max(0, state.height - layout.headerHeight),
    maxContentSize: MAX_SAFE_CONTENT_HEIGHT,
  });
  state.scrollLeft = clamped.scrollLeft;
  state.scrollTop = Math.min(clamped.scrollTop, state.verticalMapping.logicalMax);
  if (scroller) {
    scroller.scrollLeft = state.scrollLeft;
    scroller.scrollTop = logicalToPhysical(state.verticalMapping, state.scrollTop);
  }
  refreshViewport();
  positionEditor();
  scheduleDraw();
}

onMounted(() => {
  resizeObserver = new ResizeObserver(handleResize);
  if (shellRef.value) {
    resizeObserver.observe(shellRef.value);
  }
  if (scrollerRef.value) {
    resizeObserver.observe(scrollerRef.value);
  }
  handleResize();
  emitActiveInfo();
  emitHistory();
  scheduleStats();
  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);
});

function handleVisibilityChange() {
  if (document.hidden) {
    handleWindowBlur();
  }
}

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.clearTimeout(noticeTimer);
  if (dragFrame !== 0) {
    window.cancelAnimationFrame(dragFrame);
    dragFrame = 0;
  }
  if (autoHeightFrame !== 0) {
    window.cancelAnimationFrame(autoHeightFrame);
    autoHeightFrame = 0;
  }
  window.removeEventListener('pointermove', handlePointerMove);
  window.removeEventListener('pointermove', handleResizeMove);
  window.removeEventListener('blur', handleWindowBlur);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  if (frameHandle !== 0) {
    window.cancelAnimationFrame(frameHandle);
    frameHandle = 0;
  }
});
</script>

<style scoped>
.grid-shell {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--sl-border, #dfeee2);
  border-radius: 12px;
  background-color: #ffffff;
  box-shadow: 0 8px 24px rgba(7, 49, 6, 0.07);
}

.grid-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 12px;
  clip-path: inset(0 round 12px);
  pointer-events: none;
}

.grid-scroller {
  position: absolute;
  inset: 0;
  overflow: auto;
  border-radius: 12px;
  outline: none;
}

.grid-scroller:focus-visible {
  box-shadow: inset 0 0 0 2px rgba(53, 128, 81, 0.3);
}

.grid-spacer {
  pointer-events: none;
}

.grid-editor {
  position: absolute;
  z-index: 3;
  box-sizing: border-box;
  margin: 0;
  padding: 0 5px;
  border: 2px solid #358051;
  outline: none;
  background-color: #ffffff;
  color: #1f2329;
  font-family: 'Segoe UI', 'PingFang SC', sans-serif;
  font-size: 13px;
  line-height: normal;
}

.grid-notice {
  position: absolute;
  bottom: 12px;
  left: 50%;
  z-index: 4;
  padding: 6px 14px;
  border-radius: 6px;
  background-color: rgba(31, 35, 41, 0.86);
  color: #ffffff;
  font-size: 12px;
  transform: translateX(-50%);
  pointer-events: none;
}
</style>

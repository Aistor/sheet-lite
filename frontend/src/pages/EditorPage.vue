<template>
  <n-config-provider :theme-overrides="themeOverrides">
    <div class="editor-shell">
      <AppHeader />

      <FormatToolbar
        :active-style="activeStyle"
        :can-undo="canUndo"
        :can-redo="canRedo"
        @action="handleToolbarAction"
      />

      <FormulaBar
        :address="activeInfo?.address ?? 'A1'"
        :value="formulaValue"
        :editable="activeInfo?.editable ?? false"
        :placeholder="formulaPlaceholder"
        :invalid="nameBoxInvalid"
        @focus="handleFormulaFocus"
        @input="handleFormulaInput"
        @commit="handleFormulaCommit"
        @cancel="handleFormulaCancel"
        @jump="handleJump"
        @name-input="nameBoxInvalid = false"
      />

      <main class="editor-content">
        <SpreadsheetGrid
          v-for="sheet in sheets"
          v-show="sheet.id === activeSheetId"
          :key="sheet.id"
          :ref="gridRefFor(sheet.id)"
          @active-change="handleActiveChange(sheet.id, $event)"
          @active-style-change="handleStyleChange(sheet.id, $event)"
          @history-change="handleHistoryChange(sheet.id, $event)"
          @stats-change="handleStatsChange(sheet.id, $event)"
        />
      </main>

      <BottomBar
        :sheets="sheets"
        :active-sheet-id="activeSheetId"
        :stats="activeStats"
        @select="switchSheet"
        @add="addSheet"
        @rename="renameSheet"
        @delete="deleteSheet"
      />
    </div>
  </n-config-provider>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { NConfigProvider } from 'naive-ui';
import AppHeader from '@/components/AppHeader.vue';
import FormatToolbar from '@/components/FormatToolbar.vue';
import FormulaBar from '@/components/FormulaBar.vue';
import BottomBar from '@/components/BottomBar.vue';
import SpreadsheetGrid from '@/spreadsheet/SpreadsheetGrid.vue';

const sheets = ref([{ id: 'sheet-1', name: 'Sheet1' }]);
const activeSheetId = ref('sheet-1');

const gridRefs = new Map();
const gridRefCallbacks = new Map();
const gridVersion = ref(0);
const sheetInfo = ref({});
const sheetStyles = ref({});
const sheetHistory = ref({});
const sheetStats = ref({});

const activeGrid = computed(() => {
  void gridVersion.value;
  return gridRefs.get(activeSheetId.value) ?? null;
});

const activeInfo = ref(null);
const activeStyle = ref(createDefaultStyle());
const canUndo = ref(false);
const canRedo = ref(false);
const formulaValue = ref('');
const formulaEditing = ref(false);
const nameBoxInvalid = ref(false);

const activeStats = computed(() => sheetStats.value[activeSheetId.value] ?? null);

const themeOverrides = {
  common: {
    primaryColor: '#358051',
    primaryColorHover: '#2f7448',
    primaryColorPressed: '#245a3a',
    primaryColorSuppl: '#358051',
    textColorBase: '#073106',
    bodyColor: '#ffffff',
    cardColor: '#ffffff',
    borderRadius: '10px',
    fontFamily:
      "'Inter', 'PingFang SC', 'Microsoft YaHei', system-ui, -apple-system, sans-serif",
  },
  Button: {
    borderRadiusMedium: '8px',
  },
  Tag: {
    borderRadius: '999px',
  },
};

const formulaPlaceholder = computed(() => {
  const info = activeInfo.value;
  if (!info) {
    return '';
  }
  if (info.selectionKind === 'single-cell') {
    return '';
  }
  const rows = info.range.endRow - info.range.startRow;
  const columns = info.range.endCol - info.range.startCol;
  if (info.mode === 'all') {
    return '已选择全表';
  }
  if (info.mode === 'rows') {
    return `已选择 ${rows} 行`;
  }
  if (info.mode === 'columns') {
    return `已选择 ${columns} 列`;
  }
  return `已选择 ${rows} 行 × ${columns} 列`;
});

function createDefaultStyle() {
  return {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    fontFamily: null,
    fontSize: 13,
    align: 'left',
    verticalAlign: 'middle',
    wrapText: false,
    rotation: 0,
    textColor: '#1f2329',
    backgroundColor: null,
    numberFormat: 'general',
    decimals: null,
  };
}

function setGridRef(id, element) {
  if (element) {
    if (gridRefs.get(id) === element) {
      return;
    }
    gridRefs.set(id, element);
  } else {
    if (!gridRefs.has(id)) {
      return;
    }
    gridRefs.delete(id);
  }
  gridVersion.value += 1;
}

function gridRefFor(id) {
  if (!gridRefCallbacks.has(id)) {
    gridRefCallbacks.set(id, (element) => setGridRef(id, element));
  }
  return gridRefCallbacks.get(id);
}

function handleActiveChange(sheetId, info) {
  sheetInfo.value = { ...sheetInfo.value, [sheetId]: info };
  if (sheetId !== activeSheetId.value) {
    return;
  }
  activeInfo.value = info;
  nameBoxInvalid.value = false;
  if (!formulaEditing.value) {
    formulaValue.value = info.rawInput ?? '';
  }
}

function handleStyleChange(sheetId, style) {
  sheetStyles.value = { ...sheetStyles.value, [sheetId]: style };
  if (sheetId === activeSheetId.value) {
    activeStyle.value = style;
  }
}

function handleHistoryChange(sheetId, state) {
  sheetHistory.value = { ...sheetHistory.value, [sheetId]: state };
  if (sheetId === activeSheetId.value) {
    canUndo.value = state.canUndo;
    canRedo.value = state.canRedo;
  }
}

function handleStatsChange(sheetId, stats) {
  sheetStats.value = { ...sheetStats.value, [sheetId]: stats };
}

function applyActiveSheetState(id) {
  const info = sheetInfo.value[id] ?? null;
  const history = sheetHistory.value[id];
  activeInfo.value = info;
  activeStyle.value = sheetStyles.value[id] ?? createDefaultStyle();
  canUndo.value = history?.canUndo ?? false;
  canRedo.value = history?.canRedo ?? false;
  formulaEditing.value = false;
  formulaValue.value = info?.rawInput ?? '';
  nameBoxInvalid.value = false;
}

function switchSheet(id) {
  if (id === activeSheetId.value || !sheets.value.some((sheet) => sheet.id === id)) {
    return;
  }
  activeGrid.value?.commitActiveEdit?.();
  activeGrid.value?.cancelCut?.();
  activeSheetId.value = id;
  applyActiveSheetState(id);
  nextTick(() => {
    activeGrid.value?.refreshActiveState?.();
    activeGrid.value?.focusGrid?.();
  });
}

function addSheet() {
  let next = 1;
  while (sheets.value.some((sheet) => sheet.name.toLowerCase() === `sheet${next}`.toLowerCase())) {
    next += 1;
  }
  const id = `sheet-${Date.now()}-${next}`;
  sheets.value = [...sheets.value, { id, name: `Sheet${next}` }];
  nextTick(() => switchSheet(id));
}

function removeKey(record, key) {
  const next = { ...record };
  delete next[key];
  return next;
}

function deleteSheet(id) {
  if (sheets.value.length <= 1) {
    return;
  }
  const index = sheets.value.findIndex((sheet) => sheet.id === id);
  if (index < 0) {
    return;
  }
  const wasActive = id === activeSheetId.value;
  const nextSheet = sheets.value[index + 1] ?? sheets.value[index - 1];
  if (wasActive) {
    activeGrid.value?.commitActiveEdit?.();
    activeGrid.value?.cancelCut?.();
  }

  sheets.value = sheets.value.filter((sheet) => sheet.id !== id);
  sheetInfo.value = removeKey(sheetInfo.value, id);
  sheetStyles.value = removeKey(sheetStyles.value, id);
  sheetHistory.value = removeKey(sheetHistory.value, id);
  sheetStats.value = removeKey(sheetStats.value, id);
  gridRefs.delete(id);
  gridRefCallbacks.delete(id);
  gridVersion.value += 1;

  if (wasActive && nextSheet) {
    activeSheetId.value = nextSheet.id;
    applyActiveSheetState(nextSheet.id);
    nextTick(() => {
      activeGrid.value?.refreshActiveState?.();
      activeGrid.value?.focusGrid?.();
    });
  }
}

function renameSheet({ id, name }) {
  const trimmed = name.trim();
  if (trimmed === '') {
    return;
  }
  const duplicate = sheets.value.some(
    (sheet) => sheet.id !== id && sheet.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (duplicate) {
    return;
  }
  sheets.value = sheets.value.map((sheet) =>
    sheet.id === id ? { ...sheet, name: trimmed } : sheet,
  );
}

function handleFormulaFocus() {
  activeGrid.value?.commitActiveEdit?.();
  formulaEditing.value = true;
  formulaValue.value = activeInfo.value?.rawInput ?? '';
}

function handleFormulaInput(value) {
  formulaValue.value = value;
}

function commitFormula(move) {
  if (!formulaEditing.value) {
    return true;
  }
  const info = activeInfo.value;
  if (!info?.editable) {
    formulaEditing.value = false;
    return false;
  }
  formulaEditing.value = false;
  activeGrid.value?.applyInput(formulaValue.value);
  if (move === 'down') {
    activeGrid.value?.moveActive(1, 0);
  } else if (move === 'right') {
    activeGrid.value?.moveActive(0, 1);
  } else if (move === 'left') {
    activeGrid.value?.moveActive(0, -1);
  }
  activeGrid.value?.focusGrid?.();
  return true;
}

function handleFormulaCommit({ value, move }) {
  formulaValue.value = value;
  commitFormula(move);
}

function handleFormulaCancel() {
  formulaEditing.value = false;
  formulaValue.value = activeInfo.value?.rawInput ?? '';
  activeGrid.value?.focusGrid?.();
}

function handleJump(value) {
  const ok = activeGrid.value?.selectAddress?.(value) ?? false;
  nameBoxInvalid.value = !ok;
  if (ok) {
    activeGrid.value?.focusGrid?.();
  }
}

function commitAllEdits() {
  if (formulaEditing.value) {
    commitFormula(null);
  }
  activeGrid.value?.commitActiveEdit?.();
}

function handleToolbarAction({ type, payload }) {
  commitAllEdits();
  const grid = activeGrid.value;
  switch (type) {
    case 'undo':
      grid?.undo?.();
      break;
    case 'redo':
      grid?.redo?.();
      break;
    case 'style':
      grid?.applyStyle?.(payload);
      break;
    case 'border':
      grid?.applyBorder?.(payload);
      break;
    case 'number-format':
      grid?.applyNumberFormat?.(payload);
      break;
    case 'decimals':
      grid?.applyDecimals?.(payload);
      break;
    case 'hide':
      if (payload === 'rows') {
        grid?.hideSelectedRows?.();
      } else {
        grid?.hideSelectedColumns?.();
      }
      break;
    case 'show':
      if (payload === 'rows') {
        grid?.showSelectedRows?.();
      } else {
        grid?.showSelectedColumns?.();
      }
      break;
    default:
      break;
  }
}
</script>

<style scoped>
.editor-shell {
  display: flex;
  height: 100vh;
  flex-direction: column;
  overflow: hidden;
  background-color: transparent;
}

.editor-content {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px 16px 12px;
  background-color: transparent;
}
</style>

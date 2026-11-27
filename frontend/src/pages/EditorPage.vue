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
          ref="gridRef"
          @active-change="handleActiveChange"
          @active-style-change="handleStyleChange"
          @history-change="handleHistoryChange"
        />
      </main>
    </div>
  </n-config-provider>
</template>

<script setup>
import { computed, ref } from 'vue';
import { NConfigProvider } from 'naive-ui';
import AppHeader from '@/components/AppHeader.vue';
import FormatToolbar from '@/components/FormatToolbar.vue';
import FormulaBar from '@/components/FormulaBar.vue';
import SpreadsheetGrid from '@/spreadsheet/SpreadsheetGrid.vue';

const gridRef = ref(null);
const activeInfo = ref(null);
const activeStyle = ref({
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
});
const canUndo = ref(false);
const canRedo = ref(false);
const formulaValue = ref('');
const formulaEditing = ref(false);
const nameBoxInvalid = ref(false);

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

function handleActiveChange(info) {
  activeInfo.value = info;
  nameBoxInvalid.value = false;
  if (!formulaEditing.value) {
    formulaValue.value = info.rawInput ?? '';
  }
}

function handleStyleChange(style) {
  activeStyle.value = style;
}

function handleHistoryChange(state) {
  canUndo.value = state.canUndo;
  canRedo.value = state.canRedo;
}

function handleFormulaFocus() {
  gridRef.value?.commitActiveEdit?.();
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
  gridRef.value?.applyInput(formulaValue.value);
  if (move === 'down') {
    gridRef.value?.moveActive(1, 0);
  } else if (move === 'right') {
    gridRef.value?.moveActive(0, 1);
  } else if (move === 'left') {
    gridRef.value?.moveActive(0, -1);
  }
  gridRef.value?.focusGrid?.();
  return true;
}

function handleFormulaCommit({ value, move }) {
  formulaValue.value = value;
  commitFormula(move);
}

function handleFormulaCancel() {
  formulaEditing.value = false;
  formulaValue.value = activeInfo.value?.rawInput ?? '';
  gridRef.value?.focusGrid?.();
}

function handleJump(value) {
  const ok = gridRef.value?.selectAddress?.(value) ?? false;
  nameBoxInvalid.value = !ok;
  if (ok) {
    gridRef.value?.focusGrid?.();
  }
}

function commitAllEdits() {
  if (formulaEditing.value) {
    commitFormula(null);
  }
  gridRef.value?.commitActiveEdit?.();
}

function handleToolbarAction({ type, payload }) {
  commitAllEdits();
  switch (type) {
    case 'undo':
      gridRef.value?.undo?.();
      break;
    case 'redo':
      gridRef.value?.redo?.();
      break;
    case 'style':
      gridRef.value?.applyStyle?.(payload);
      break;
    case 'border':
      gridRef.value?.applyBorder?.(payload);
      break;
    case 'number-format':
      gridRef.value?.applyNumberFormat?.(payload);
      break;
    case 'decimals':
      gridRef.value?.applyDecimals?.(payload);
      break;
    case 'hide':
      if (payload === 'rows') {
        gridRef.value?.hideSelectedRows?.();
      } else {
        gridRef.value?.hideSelectedColumns?.();
      }
      break;
    case 'show':
      if (payload === 'rows') {
        gridRef.value?.showSelectedRows?.();
      } else {
        gridRef.value?.showSelectedColumns?.();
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
  padding: 12px 16px 16px;
  background-color: transparent;
}
</style>

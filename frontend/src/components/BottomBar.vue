<template>
  <footer class="bottom-bar">
    <div class="sheet-tabs">
      <template v-for="sheet in sheets" :key="sheet.id">
        <div v-if="editingId === sheet.id" class="sheet-tab sheet-tab-editing">
          <input
            ref="renameInputRef"
            v-model="draftName"
            class="sheet-rename-input"
            type="text"
            maxlength="40"
            @keydown.enter.prevent="commitRename"
            @keydown.esc.prevent="cancelRename"
            @blur="commitRename"
          />
        </div>
        <button
          v-else
          class="sheet-tab"
          :class="{ 'sheet-tab-active': sheet.id === activeSheetId }"
          type="button"
          @click="emit('select', sheet.id)"
          @dblclick.stop="startRename(sheet)"
        >
          {{ sheet.name }}
        </button>
      </template>
      <button class="sheet-add" type="button" title="新建工作表" @click="emit('add')">+</button>
    </div>

    <div class="status-info">{{ statusText }}</div>
  </footer>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';

const props = defineProps({
  sheets: { type: Array, default: () => [] },
  activeSheetId: { type: String, default: '' },
  stats: { type: Object, default: null },
});

const emit = defineEmits(['select', 'add', 'rename']);

const editingId = ref('');
const draftName = ref('');
const renameInputRef = ref(null);

const numberFormatter = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
});

function formatNumber(value) {
  return value === null || value === undefined ? '—' : numberFormatter.format(value);
}

const statusText = computed(() => {
  const stats = props.stats;
  if (!stats || stats.single || stats.count === 0) {
    return '就绪';
  }
  const parts = [`计数 ${stats.count}`];
  if (stats.numericCount > 0) {
    parts.push(
      `数值 ${stats.numericCount}`,
      `求和 ${formatNumber(stats.sum)}`,
      `平均 ${formatNumber(stats.average)}`,
      `最小 ${formatNumber(stats.min)}`,
      `最大 ${formatNumber(stats.max)}`,
    );
  }
  return parts.join('  ·  ');
});

function startRename(sheet) {
  editingId.value = sheet.id;
  draftName.value = sheet.name;
  nextTick(() => {
    renameInputRef.value?.focus();
    renameInputRef.value?.select();
  });
}

function commitRename() {
  if (!editingId.value) {
    return;
  }
  const id = editingId.value;
  const name = draftName.value.trim();
  editingId.value = '';
  if (name === '') {
    return;
  }
  const duplicate = props.sheets.some(
    (sheet) => sheet.id !== id && sheet.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    return;
  }
  emit('rename', { id, name });
}

function cancelRename() {
  editingId.value = '';
}
</script>

<style scoped>
.bottom-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 40px;
  padding: 0 16px;
  border-top: 1px solid var(--sl-border, #dfeee2);
  background-color: #ffffff;
}

.sheet-tabs {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
}

.sheet-tab {
  flex: 0 0 auto;
  padding: 5px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background-color: transparent;
  color: #365c43;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.sheet-tab:hover {
  background-color: #f0f9f2;
}

.sheet-tab-active {
  border-color: #cfe6d5;
  background-color: #eaf6ec;
  color: var(--sl-ink, #073106);
  font-weight: 600;
}

.sheet-tab-editing {
  padding: 2px;
}

.sheet-rename-input {
  width: 110px;
  padding: 4px 8px;
  border: 1px solid #358051;
  border-radius: 7px;
  color: var(--sl-ink, #073106);
  font-family: inherit;
  font-size: 12px;
  outline: none;
}

.sheet-add {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  border: 1px solid #dfeee2;
  border-radius: 7px;
  background-color: #ffffff;
  color: #365c43;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.sheet-add:hover {
  background-color: #f0f9f2;
}

.status-info {
  flex: 0 1 auto;
  overflow: hidden;
  color: var(--sl-muted, #5f7a66);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>

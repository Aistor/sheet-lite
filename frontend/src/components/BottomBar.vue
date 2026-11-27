<template>
  <footer class="bottom-bar">
    <div class="sheet-tabs">
      <template v-for="sheet in sheets" :key="sheet.id">
        <div v-if="editingId === sheet.id" class="sheet-tab-wrap sheet-tab-editing">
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
        <div
          v-else
          class="sheet-tab-wrap"
          :class="{ 'sheet-tab-wrap-active': sheet.id === activeSheetId }"
        >
          <button
            class="sheet-tab"
            type="button"
            @click="emit('select', sheet.id)"
            @dblclick.stop="startRename(sheet)"
          >
            {{ sheet.name }}
          </button>
          <button
            v-if="sheets.length > 1"
            class="sheet-close"
            type="button"
            :title="`删除 ${sheet.name}`"
            @click.stop="requestDelete(sheet)"
          >
            ×
          </button>
        </div>
      </template>
      <button class="sheet-add" type="button" title="新建工作表" @click="emit('add')">+</button>
    </div>

    <div class="status-info">{{ statusText }}</div>
  </footer>

  <Teleport to="body">
    <div
      v-if="pendingDelete"
      class="sheet-dialog-backdrop"
      @pointerdown.self="cancelDelete"
      @keydown.esc="cancelDelete"
    >
      <div ref="dialogRef" class="sheet-dialog" role="dialog" aria-modal="true" tabindex="-1">
        <h3>删除工作表</h3>
        <p>确定删除“{{ pendingDelete.name }}”？该操作只影响当前会话。</p>
        <div class="sheet-dialog-actions">
          <button type="button" class="dialog-secondary" @click="cancelDelete">取消</button>
          <button type="button" class="dialog-danger" @click="confirmDelete">删除</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';

const props = defineProps({
  sheets: { type: Array, default: () => [] },
  activeSheetId: { type: String, default: '' },
  stats: { type: Object, default: null },
});

const emit = defineEmits(['select', 'add', 'rename', 'delete']);

const editingId = ref('');
const draftName = ref('');
const renameInputRef = ref(null);
const pendingDelete = ref(null);
const dialogRef = ref(null);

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

function requestDelete(sheet) {
  if (props.sheets.length <= 1) {
    return;
  }
  pendingDelete.value = sheet;
  nextTick(() => {
    dialogRef.value?.focus();
  });
}

function cancelDelete() {
  pendingDelete.value = null;
}

function confirmDelete() {
  const sheet = pendingDelete.value;
  pendingDelete.value = null;
  if (sheet) {
    emit('delete', sheet.id);
  }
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

.sheet-tab-wrap {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  border: 1px solid transparent;
  border-radius: 8px;
  background-color: transparent;
}

.sheet-tab-wrap:hover {
  background-color: #f0f9f2;
}

.sheet-tab-wrap-active {
  border-color: #cfe6d5;
  background-color: #eaf6ec;
}

.sheet-tab {
  padding: 5px 8px 5px 12px;
  border: 0;
  border-radius: 8px;
  background-color: transparent;
  color: #365c43;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.sheet-tab-wrap-active .sheet-tab {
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

.sheet-close {
  width: 20px;
  height: 20px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background-color: transparent;
  color: #6f8a76;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
}

.sheet-tab-wrap:hover .sheet-close,
.sheet-tab-wrap-active .sheet-close {
  opacity: 1;
}

.sheet-close:hover {
  background-color: rgba(217, 48, 37, 0.12);
  color: #b42318;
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

.sheet-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10002;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(7, 49, 6, 0.12);
}

.sheet-dialog {
  width: 300px;
  padding: 18px;
  border: 1px solid var(--sl-border, #dfeee2);
  border-radius: 14px;
  background-color: #ffffff;
  box-shadow: 0 24px 60px rgba(7, 49, 6, 0.18);
  outline: none;
}

.sheet-dialog h3 {
  margin: 0 0 10px;
  color: var(--sl-ink, #073106);
  font-size: 15px;
}

.sheet-dialog p {
  margin: 0 0 16px;
  color: var(--sl-muted, #5f7a66);
  font-size: 12px;
  line-height: 1.5;
}

.sheet-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.sheet-dialog-actions button {
  padding: 7px 14px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.dialog-secondary {
  border: 1px solid #dfeee2;
  background-color: #ffffff;
  color: #365c43;
}

.dialog-danger {
  border: 0;
  background-color: #b42318;
  color: #ffffff;
}

.dialog-danger:hover {
  background-color: #961b12;
}
</style>

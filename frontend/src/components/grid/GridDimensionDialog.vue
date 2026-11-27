<template>
  <Teleport to="body">
    <div v-if="open" class="dimension-backdrop" @pointerdown.self="cancel">
      <form class="dimension-dialog" @submit.prevent="confirm">
        <h3>{{ title }}</h3>
        <label class="dimension-field">
          <span>数值</span>
          <input
            ref="inputRef"
            v-model="draft"
            type="number"
            :min="min"
            :max="max"
            step="1"
            @keydown.esc.prevent="cancel"
          />
          <span class="dimension-unit">px</span>
        </label>
        <p class="dimension-hint">范围 {{ min }}–{{ max }} px</p>
        <div class="dimension-actions">
          <button type="button" class="button-secondary" @click="cancel">取消</button>
          <button type="submit" class="button-primary">确定</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '调整尺寸' },
  value: { type: Number, default: 24 },
  min: { type: Number, default: 8 },
  max: { type: Number, default: 1000 },
});

const emit = defineEmits(['confirm', 'cancel']);
const inputRef = ref(null);
const draft = ref(props.value);

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      return;
    }
    draft.value = props.value;
    await nextTick();
    inputRef.value?.focus();
    inputRef.value?.select();
  },
);

function confirm() {
  const value = Math.round(Number(draft.value));
  if (!Number.isFinite(value)) {
    return;
  }
  emit('confirm', Math.min(props.max, Math.max(props.min, value)));
}

function cancel() {
  emit('cancel');
}
</script>

<style scoped>
.dimension-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10001;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(7, 49, 6, 0.12);
}

.dimension-dialog {
  width: 280px;
  padding: 18px;
  border: 1px solid var(--sl-border, #dfeee2);
  border-radius: 14px;
  background-color: #ffffff;
  box-shadow: 0 24px 60px rgba(7, 49, 6, 0.18);
}

.dimension-dialog h3 {
  margin: 0 0 14px;
  color: var(--sl-ink, #073106);
  font-size: 15px;
}

.dimension-field {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--sl-muted, #5f7a66);
  font-size: 12px;
}

.dimension-field input {
  width: 100px;
  padding: 6px 8px;
  border: 1px solid #dfeee2;
  border-radius: 8px;
  color: var(--sl-ink, #073106);
  font-family: inherit;
  font-size: 13px;
  outline: none;
}

.dimension-field input:focus {
  border-color: #358051;
  box-shadow: 0 0 0 2px rgba(53, 128, 81, 0.14);
}

.dimension-unit {
  color: var(--sl-muted, #5f7a66);
}

.dimension-hint {
  margin: 8px 0 16px;
  color: #8ca797;
  font-size: 11px;
}

.dimension-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.dimension-actions button {
  padding: 7px 14px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.button-secondary {
  border: 1px solid #dfeee2;
  background-color: #ffffff;
  color: #365c43;
}

.button-primary {
  border: 0;
  background-color: #358051;
  color: #ffffff;
}

.button-primary:hover {
  background-color: #2f7448;
}
</style>

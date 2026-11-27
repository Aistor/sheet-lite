<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="menuRef"
      class="grid-context-menu"
      role="menu"
      :style="{ left: `${position.left}px`, top: `${position.top}px` }"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <template v-for="(group, groupIndex) in groups" :key="groupIndex">
        <div v-if="groupIndex > 0" class="menu-divider" role="separator" />
        <button
          v-for="entry in group.items"
          :key="entry.id"
          class="menu-item"
          :data-id="entry.id"
          :class="{ 'menu-item-active': entry.id === activeId }"
          type="button"
          role="menuitem"
          :disabled="entry.disabled"
          :title="entry.disabled ? entry.hint || '' : ''"
          @click="choose(entry)"
          @mouseenter="setActive(entry)"
        >
          <span>{{ entry.label }}</span>
        </button>
      </template>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  groups: { type: Array, default: () => [] },
});

const emit = defineEmits(['select', 'close']);

const menuRef = ref(null);
const position = ref({ left: props.x, top: props.y });
const activeId = ref('');

const enabledItems = computed(() =>
  props.groups.flatMap((group) => group.items.filter((entry) => !entry.disabled)),
);

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      removeListeners();
      activeId.value = '';
      return;
    }
    position.value = { left: props.x, top: props.y };
    await nextTick();
    clampToViewport();
    focusMenu();
    addListeners();
  },
);

watch(
  () => [props.x, props.y],
  () => {
    position.value = { left: props.x, top: props.y };
    if (props.open) {
      nextTick(clampToViewport);
    }
  },
);

function clampToViewport() {
  const element = menuRef.value;
  if (!element) {
    return;
  }
  const margin = 8;
  const rect = element.getBoundingClientRect();
  let left = props.x;
  let top = props.y;
  if (left + rect.width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - rect.width - margin);
  }
  if (top + rect.height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - rect.height - margin);
  }
  position.value = { left, top };
}

function focusMenu() {
  const element = menuRef.value;
  if (!element) {
    return;
  }
  const first = element.querySelector('.menu-item:not(:disabled)');
  first?.focus();
  activeId.value = first?.dataset.id ?? '';
}

function setActive(entry) {
  if (!entry.disabled) {
    activeId.value = entry.id;
  }
}

function choose(entry) {
  if (!entry.disabled) {
    emit('select', entry.id);
  }
}

function handleKeyDown(event) {
  if (!props.open) {
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }
  if (event.key === 'Tab') {
    close();
    return;
  }
  const items = enabledItems.value;
  if (items.length === 0) {
    return;
  }
  const currentIndex = items.findIndex((entry) => entry.id === activeId.value);
  let nextIndex = currentIndex;
  if (event.key === 'ArrowDown') {
    nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
  } else if (event.key === 'ArrowUp') {
    nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = items.length - 1;
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    const entry = items[currentIndex];
    if (entry) {
      emit('select', entry.id);
    }
    return;
  } else {
    return;
  }
  event.preventDefault();
  activeId.value = items[nextIndex].id;
  const element = menuRef.value?.querySelector(`[data-id="${items[nextIndex].id}"]`);
  element?.focus();
}

function handlePointerDown(event) {
  if (!menuRef.value?.contains(event.target)) {
    close();
  }
}

function close() {
  emit('close');
}

function addListeners() {
  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('scroll', close, true);
  window.addEventListener('resize', close);
}

function removeListeners() {
  document.removeEventListener('pointerdown', handlePointerDown, true);
  document.removeEventListener('keydown', handleKeyDown, true);
  window.removeEventListener('scroll', close, true);
  window.removeEventListener('resize', close);
}

onBeforeUnmount(removeListeners);
</script>

<style scoped>
.grid-context-menu {
  position: fixed;
  z-index: 10000;
  min-width: 184px;
  padding: 6px;
  border: 1px solid var(--sl-border, #dfeee2);
  border-radius: 12px;
  background-color: #ffffff;
  box-shadow: 0 16px 40px rgba(7, 49, 6, 0.16);
}

.menu-item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background-color: transparent;
  color: var(--sl-ink, #073106);
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.menu-item:hover:not(:disabled),
.menu-item:focus-visible {
  background-color: #f0f9f2;
  outline: none;
}

.menu-item:disabled {
  color: #a9bdae;
  cursor: not-allowed;
}

.menu-item-active {
  background-color: #eaf6ec;
}

.menu-divider {
  height: 1px;
  margin: 5px 4px;
  background-color: #edf5ef;
}
</style>

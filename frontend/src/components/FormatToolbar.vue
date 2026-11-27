<template>
  <div class="format-toolbar" role="toolbar" aria-label="格式工具栏">
    <div class="toolbar-group" data-group="history">
      <n-button-group size="small">
        <n-button :disabled="!canUndo" title="撤销（Ctrl+Z）" @click="action('undo')">
          <n-icon><UndoOutlined /></n-icon>
        </n-button>
        <n-button :disabled="!canRedo" title="恢复（Ctrl+Y）" @click="action('redo')">
          <n-icon><RedoOutlined /></n-icon>
        </n-button>
      </n-button-group>
      <n-button size="small" disabled title="格式刷（UI-3）">
        <n-icon><FormatPaintOutlined /></n-icon>
      </n-button>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="font">
      <select
        class="font-select"
        :value="activeStyle.fontFamily ?? ''"
        title="字体"
        @change="setFontFamily($event.target.value)"
      >
        <option v-for="option in fontOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <n-input-number
        class="size-input"
        size="small"
        :min="MIN_FONT_SIZE"
        :max="MAX_FONT_SIZE"
        :value="activeStyle.fontSize"
        title="字号"
        @update:value="setFontSize"
      />
      <n-button
        size="small"
        :disabled="activeStyle.fontSize >= MAX_FONT_SIZE"
        title="增大字号"
        @click="stepFontSize(1)"
      >
        <n-icon><TextIncreaseOutlined /></n-icon>
      </n-button>
      <n-button
        size="small"
        :disabled="activeStyle.fontSize <= MIN_FONT_SIZE"
        title="减小字号"
        @click="stepFontSize(-1)"
      >
        <n-icon><TextDecreaseOutlined /></n-icon>
      </n-button>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="text">
      <n-button-group size="small">
        <n-button
          :type="activeStyle.bold ? 'primary' : 'default'"
          title="加粗（Ctrl+B）"
          @click="toggle('bold')"
        >
          <n-icon><FormatBoldOutlined /></n-icon>
        </n-button>
        <n-button
          :type="activeStyle.italic ? 'primary' : 'default'"
          title="斜体（Ctrl+I）"
          @click="toggle('italic')"
        >
          <n-icon><FormatItalicOutlined /></n-icon>
        </n-button>
        <n-button
          :type="activeStyle.underline ? 'primary' : 'default'"
          title="下划线（Ctrl+U）"
          @click="toggle('underline')"
        >
          <n-icon><FormatUnderlinedOutlined /></n-icon>
        </n-button>
        <n-button
          :type="activeStyle.strike ? 'primary' : 'default'"
          title="删除线"
          @click="toggle('strike')"
        >
          <n-icon><StrikethroughSOutlined /></n-icon>
        </n-button>
      </n-button-group>

      <n-popover v-model:show="textColorOpen" trigger="click" placement="bottom-start">
        <template #trigger>
          <n-button size="small" title="文本颜色">
            <n-icon><FormatColorTextOutlined /></n-icon>
            <span class="color-indicator" :style="{ backgroundColor: activeStyle.textColor }" />
          </n-button>
        </template>
        <div class="swatch-grid">
          <button
            v-for="color in textColors"
            :key="`text-${color}`"
            class="swatch"
            :style="{ backgroundColor: color }"
            :title="color"
            @click="applyStyle({ textColor: color }); textColorOpen = false"
          />
        </div>
      </n-popover>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="fill">
      <n-popover v-model:show="fillOpen" trigger="click" placement="bottom-start">
        <template #trigger>
          <n-button size="small" title="填充颜色">
            <n-icon><FormatColorFillOutlined /></n-icon>
            <span
              class="color-indicator"
              :style="{ backgroundColor: activeStyle.backgroundColor ?? '#ffffff' }"
            />
          </n-button>
        </template>
        <div class="swatch-grid">
          <button
            v-for="color in fillColors"
            :key="`fill-${color.label}`"
            class="swatch"
            :style="{ backgroundColor: color.value ?? '#ffffff' }"
            :title="color.label"
            @click="applyStyle({ backgroundColor: color.value }); fillOpen = false"
          >
            <span v-if="color.value === null" class="swatch-none">/</span>
          </button>
        </div>
      </n-popover>

      <n-popover v-model:show="borderOpen" trigger="click" placement="bottom-start">
        <template #trigger>
          <n-button size="small" title="边框">
            <n-icon><BorderAllOutlined /></n-icon>
          </n-button>
        </template>
        <div class="menu-column">
          <n-button text size="small" @click="action('border', 'all'); borderOpen = false">全部边框</n-button>
          <n-button text size="small" @click="action('border', 'outer'); borderOpen = false">外框</n-button>
          <n-button text size="small" @click="action('border', 'none'); borderOpen = false">无边框</n-button>
        </div>
      </n-popover>

      <n-button size="small" disabled title="合并单元格（UI-4）">
        <n-icon><MergeTypeOutlined /></n-icon>
      </n-button>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="align">
      <n-button-group size="small">
        <n-button
          :type="activeStyle.align === 'left' ? 'primary' : 'default'"
          title="左对齐"
          @click="applyStyle({ align: 'left' })"
        >
          <n-icon><FormatAlignLeftOutlined /></n-icon>
        </n-button>
        <n-button
          :type="activeStyle.align === 'center' ? 'primary' : 'default'"
          title="居中"
          @click="applyStyle({ align: 'center' })"
        >
          <n-icon><FormatAlignCenterOutlined /></n-icon>
        </n-button>
        <n-button
          :type="activeStyle.align === 'right' ? 'primary' : 'default'"
          title="右对齐"
          @click="applyStyle({ align: 'right' })"
        >
          <n-icon><FormatAlignRightOutlined /></n-icon>
        </n-button>
        <n-button disabled title="两端对齐（UI-2）">
          <n-icon><FormatAlignJustifyOutlined /></n-icon>
        </n-button>
      </n-button-group>

      <n-popover v-model:show="verticalOpen" trigger="click" placement="bottom-start">
        <template #trigger>
          <n-button size="small" title="垂直对齐">
            <n-icon><VerticalAlignCenterOutlined /></n-icon>
          </n-button>
        </template>
        <div class="menu-column">
          <n-button
            text
            size="small"
            :type="activeStyle.verticalAlign === 'top' ? 'primary' : 'default'"
            @click="setVerticalAlign('top')"
          >
            顶端对齐
          </n-button>
          <n-button
            text
            size="small"
            :type="activeStyle.verticalAlign === 'middle' ? 'primary' : 'default'"
            @click="setVerticalAlign('middle')"
          >
            垂直居中
          </n-button>
          <n-button
            text
            size="small"
            :type="activeStyle.verticalAlign === 'bottom' ? 'primary' : 'default'"
            @click="setVerticalAlign('bottom')"
          >
            底端对齐
          </n-button>
        </div>
      </n-popover>

      <n-button
        size="small"
        :type="activeStyle.wrapText ? 'primary' : 'default'"
        title="文本换行"
        @click="toggle('wrapText')"
      >
        <n-icon><WrapTextOutlined /></n-icon>
      </n-button>

      <n-popover v-model:show="rotationOpen" trigger="click" placement="bottom-start">
        <template #trigger>
          <n-button size="small" :type="activeStyle.rotation !== 0 ? 'primary' : 'default'" title="文本旋转">
            <n-icon><RotateRightOutlined /></n-icon>
          </n-button>
        </template>
        <div class="menu-column">
          <n-button
            v-for="angle in rotationOptions"
            :key="angle"
            text
            size="small"
            :type="activeStyle.rotation === angle ? 'primary' : 'default'"
            @click="setRotation(angle)"
          >
            {{ angle === 0 ? '不旋转' : `${angle}°` }}
          </n-button>
        </div>
      </n-popover>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="number">
      <n-icon class="control-icon"><NumbersOutlined /></n-icon>
      <n-select
        class="format-select"
        size="small"
        :value="activeStyle.numberFormat"
        :options="formatOptions"
        title="数字格式"
        @update:value="action('number-format', $event)"
      />
      <n-button
        size="small"
        :type="activeStyle.numberFormat === 'percent' ? 'primary' : 'default'"
        title="百分比"
        @click="action('number-format', 'percent')"
      >
        <n-icon><PercentOutlined /></n-icon>
      </n-button>
      <n-button size="small" title="增加小数位数" @click="stepDecimals(1)">
        <n-icon><AddOutlined /></n-icon>
      </n-button>
      <n-button size="small" title="减小小数位数" @click="stepDecimals(-1)">
        <n-icon><RemoveOutlined /></n-icon>
      </n-button>
      <n-button size="small" disabled title="公式（阶段 6）">
        <n-icon><FunctionsOutlined /></n-icon>
      </n-button>
    </div>

    <n-divider vertical />

    <div class="toolbar-group" data-group="data">
      <n-button size="small" disabled title="筛选（后续数据处理阶段）">
        <n-icon><FilterAltOutlined /></n-icon>
      </n-button>
      <n-button size="small" disabled title="排序（后续数据处理阶段）">
        <n-icon><SortOutlined /></n-icon>
      </n-button>
    </div>

    <div class="toolbar-spacer" />

    <n-popover v-model:show="moreOpen" trigger="click" placement="bottom-end">
      <template #trigger>
        <n-button size="small" title="更多行列操作">更多</n-button>
      </template>
      <div class="menu-column">
        <n-button text size="small" @click="action('hide', 'rows'); moreOpen = false">隐藏行</n-button>
        <n-button text size="small" @click="action('hide', 'columns'); moreOpen = false">隐藏列</n-button>
        <n-button text size="small" @click="action('show', 'rows'); moreOpen = false">显示行</n-button>
        <n-button text size="small" @click="action('show', 'columns'); moreOpen = false">显示列</n-button>
      </div>
    </n-popover>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { NButton, NButtonGroup, NDivider, NIcon, NInputNumber, NPopover, NSelect } from 'naive-ui';
import {
  AddOutlined,
  BorderAllOutlined,
  FilterAltOutlined,
  FormatAlignCenterOutlined,
  FormatAlignJustifyOutlined,
  FormatAlignLeftOutlined,
  FormatAlignRightOutlined,
  FormatBoldOutlined,
  FormatColorFillOutlined,
  FormatColorTextOutlined,
  FormatItalicOutlined,
  FormatPaintOutlined,
  FormatUnderlinedOutlined,
  FunctionsOutlined,
  MergeTypeOutlined,
  NumbersOutlined,
  PercentOutlined,
  RedoOutlined,
  RemoveOutlined,
  RotateRightOutlined,
  SortOutlined,
  StrikethroughSOutlined,
  TextDecreaseOutlined,
  TextIncreaseOutlined,
  UndoOutlined,
  VerticalAlignCenterOutlined,
  WrapTextOutlined,
} from '@vicons/material';
import {
  FONT_FAMILIES,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
} from '@/spreadsheet/core/style.js';

const props = defineProps({
  activeStyle: { type: Object, required: true },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
});

const emit = defineEmits(['action']);

const formatOptions = [
  { label: '常规', value: 'general' },
  { label: '数值', value: 'number' },
  { label: '百分比', value: 'percent' },
  { label: '日期', value: 'date' },
];

const FONT_LABELS = {
  'Microsoft YaHei': '微软雅黑',
  SimSun: '宋体',
  DengXian: '等线',
  Arial: 'Arial',
  Calibri: 'Calibri',
  Georgia: 'Georgia',
};

const fontOptions = [
  { label: '默认', value: '' },
  ...FONT_FAMILIES.map((family) => ({
    label: FONT_LABELS[family] ?? family,
    value: family,
  })),
];

const rotationOptions = [0, 45, -45, 90];

const textColorOpen = ref(false);
const fillOpen = ref(false);
const borderOpen = ref(false);
const verticalOpen = ref(false);
const rotationOpen = ref(false);
const moreOpen = ref(false);

const textColors = ['#1f2329', '#d93025', '#1a73e8', '#188038', '#b06000'];

const fillColors = [
  { label: '无填充', value: null },
  { label: '浅黄', value: '#fff2cc' },
  { label: '浅绿', value: '#d9ead3' },
  { label: '浅蓝', value: '#dbe9f6' },
  { label: '浅粉', value: '#fce4ec' },
];

function action(type, payload) {
  emit('action', { type, payload });
}

function applyStyle(patch) {
  action('style', patch);
}

function toggle(key) {
  applyStyle({ [key]: !props.activeStyle[key] });
}

function setFontFamily(value) {
  applyStyle({ fontFamily: value || null });
}

function setFontSize(value) {
  const size = Number(value);
  if (!Number.isFinite(size)) {
    return;
  }
  applyStyle({
    fontSize: Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size))),
  });
}

function stepFontSize(delta) {
  const current = Number.isFinite(props.activeStyle.fontSize)
    ? props.activeStyle.fontSize
    : 13;
  const next = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, current + delta));
  if (next !== current) {
    applyStyle({ fontSize: next });
  }
}

function setVerticalAlign(value) {
  applyStyle({ verticalAlign: value });
  verticalOpen.value = false;
}

function setRotation(value) {
  applyStyle({ rotation: value });
  rotationOpen.value = false;
}

function stepDecimals(delta) {
  const style = props.activeStyle;
  const current = Number.isInteger(style.decimals)
    ? style.decimals
    : style.numberFormat === 'percent'
      ? 0
      : 2;
  const next = Math.min(6, Math.max(0, current + delta));
  if (next !== current) {
    applyStyle({ decimals: next });
  }
}
</script>

<style scoped>
.format-toolbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-bottom: 1px solid #e5e7eb;
  background-color: #ffffff;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 2px;
}

.toolbar-spacer {
  flex: 1 1 auto;
}

.control-text {
  margin-left: 2px;
  color: #4b5563;
  font-size: 12px;
}

.control-icon {
  color: #6b7280;
  font-size: 16px;
}

.font-select {
  width: 88px;
  height: 28px;
  padding: 0 6px;
  border: 1px solid #dfeee2;
  border-radius: 8px;
  background-color: #f7fbf8;
  color: var(--sl-ink, #073106);
  font-family: inherit;
  font-size: 12px;
  outline: none;
}

.font-select:focus {
  border-color: #358051;
  box-shadow: 0 0 0 2px rgba(53, 128, 81, 0.14);
}

.size-input {
  width: 54px;
}

.format-select {
  width: 88px;
}

.color-indicator {
  display: inline-block;
  width: 10px;
  height: 3px;
  margin-left: 2px;
  border-radius: 1px;
  vertical-align: middle;
}

.swatch-grid {
  display: grid;
  grid-template-columns: repeat(5, 22px);
  gap: 6px;
}

.swatch {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  cursor: pointer;
  line-height: 18px;
}

.swatch-none {
  color: #6b7280;
  font-size: 12px;
}

.menu-column {
  display: flex;
  min-width: 104px;
  flex-direction: column;
  gap: 6px;
  align-items: flex-start;
}

/* 现代外壳样式：绿色品牌、卡片化工具栏、轻量悬停 */
.format-toolbar {
  margin: 12px 16px 0;
  padding: 6px 10px;
  border: 1px solid var(--sl-border, #dfeee2);
  border-bottom: 1px solid var(--sl-border, #dfeee2);
  border-radius: 12px;
  background-color: rgba(255, 255, 255, 0.94);
  box-shadow: 0 4px 14px rgba(7, 49, 6, 0.05);
}

.format-toolbar :deep(.n-divider--vertical) {
  height: 20px;
  margin: 0 2px;
  background-color: #e3f0e6;
}

.toolbar-group {
  gap: 2px;
}

.format-toolbar :deep(.n-button:not(.n-button--primary-type)) {
  --n-color: transparent;
  --n-color-hover: #f0f9f2;
  --n-color-pressed: #e3f3e7;
  --n-border: 1px solid transparent;
  --n-border-hover: 1px solid transparent;
  --n-border-pressed: 1px solid transparent;
  --n-text-color: #365c43;
  --n-text-color-hover: #073106;
  --n-text-color-pressed: #073106;
  --n-text-color-disabled: #a9bdae;
  --n-color-disabled: transparent;
  border-radius: 8px;
}

/* 隐藏 Naive Button 的描边层，让按钮与工具栏融为一体。 */
.format-toolbar :deep(.n-button__border),
.format-toolbar :deep(.n-button__state-border) {
  display: none !important;
}

.format-toolbar :deep(.n-base-selection) {
  --n-border: 1px solid transparent;
  --n-border-hover: 1px solid #cfe6d5;
  --n-border-active: 1px solid #358051;
  --n-border-focus: 1px solid #358051;
  --n-box-shadow-focus: 0 0 0 2px rgba(53, 128, 81, 0.14);
  border-radius: 8px;
  background-color: #f7fbf8;
}

.format-toolbar :deep(.n-base-selection-label) {
  color: #073106;
}

.format-toolbar :deep(.n-button--primary-type) {
  --n-color: #358051;
  --n-color-hover: #2f7448;
  --n-color-pressed: #245a3a;
  --n-text-color: #ffffff;
  --n-text-color-hover: #ffffff;
  --n-text-color-pressed: #ffffff;
  border-radius: 8px;
}
</style>

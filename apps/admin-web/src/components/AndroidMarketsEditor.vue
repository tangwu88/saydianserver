<script setup lang="ts">
import type { DownloadMarketContract } from "@saydian/app-contracts/download";

const props = defineProps<{ modelValue: DownloadMarketContract[] }>();
const emit = defineEmits<{ "update:modelValue": [DownloadMarketContract[]] }>();
function update(index: number, field: "name" | "url", value: string) {
  emit(
    "update:modelValue",
    props.modelValue.map((row, i) =>
      i === index ? { ...row, [field]: value } : row,
    ),
  );
}
function move(index: number, offset: number) {
  const rows = [...props.modelValue];
  const [row] = rows.splice(index, 1);
  if (row) rows.splice(index + offset, 0, row);
  emit("update:modelValue", rows);
}
</script>

<template>
  <el-form-item label="安卓应用市场">
    <div class="market-editor">
      <p class="muted">
        按顺序显示在该 App 下载页。待开放时隐藏；最多 20 个，链接需使用 HTTPS。
      </p>
      <div
        v-for="(market, index) in modelValue"
        :key="index"
        class="market-row"
      >
        <el-input
          :model-value="market.name"
          :aria-label="`应用市场 ${index + 1} 名称`"
          placeholder="市场名称，如华为应用市场"
          maxlength="40"
          @update:model-value="update(index, 'name', $event)"
        />
        <el-input
          :model-value="market.url"
          :aria-label="`应用市场 ${index + 1} 链接`"
          placeholder="https://..."
          maxlength="500"
          @update:model-value="update(index, 'url', $event)"
        />
        <div>
          <el-button
            size="small"
            :disabled="index === 0"
            @click="move(index, -1)"
            >上移</el-button
          >
          <el-button
            size="small"
            :disabled="index === modelValue.length - 1"
            @click="move(index, 1)"
            >下移</el-button
          >
          <el-button
            size="small"
            type="danger"
            plain
            @click="
              emit(
                'update:modelValue',
                modelValue.filter((_, i) => i !== index),
              )
            "
            >删除</el-button
          >
        </div>
      </div>
      <el-button
        :disabled="modelValue.length >= 20"
        @click="
          emit('update:modelValue', [...modelValue, { name: '', url: '' }])
        "
        >添加应用市场</el-button
      >
    </div>
  </el-form-item>
</template>

<style scoped>
.market-editor {
  width: 100%;
}
.market-editor p {
  line-height: 1.6;
  margin: 0 0 10px;
}
.market-row {
  display: grid;
  gap: 8px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--el-border-color);
}
</style>

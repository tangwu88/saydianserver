<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { api, readableError, responseData } from "../api";

const props = defineProps<{
  memberId: string;
  createRequestKey: () => string;
}>();

const memberPath = `/members/${encodeURIComponent(props.memberId)}`;
const remainingCredits = ref<number>();
const loading = ref(false);
const balanceError = ref("");
const editing = ref(false);
const direction = ref<"increase" | "decrease">("increase");
const amount = ref<number>();
const reason = ref("");
const saving = ref(false);
const adjustmentError = ref("");
const cleanReason = computed(() => reason.value.replace(/\s+/g, " ").trim());
const canSubmit = computed(
  () =>
    remainingCredits.value !== undefined &&
    typeof amount.value === "number" &&
    Number.isSafeInteger(amount.value) &&
    amount.value > 0 &&
    cleanReason.value.length >= 2 &&
    cleanReason.value.length <= 200,
);
let pending:
  { delta: number; reason: string; idempotencyKey: string } | undefined;
let disposed = false;

async function loadBalance() {
  loading.value = true;
  balanceError.value = "";
  try {
    const result = responseData<{ remainingCredits: number }>(
      await api.get(`${memberPath}/analysis-credits`),
    );
    if (
      !result ||
      !Number.isSafeInteger(result.remainingCredits) ||
      result.remainingCredits < 0
    ) {
      throw new Error("分析次数响应不完整");
    }
    if (!disposed) remainingCredits.value = result.remainingCredits;
  } catch (error) {
    if (!disposed) balanceError.value = readableError(error);
  } finally {
    if (!disposed) loading.value = false;
  }
}

async function adjustCredits() {
  if (
    loading.value ||
    saving.value ||
    !canSubmit.value ||
    amount.value === undefined
  )
    return;
  const delta = direction.value === "increase" ? amount.value : -amount.value;
  const adjustmentReason = cleanReason.value;
  if (
    !pending ||
    pending.delta !== delta ||
    pending.reason !== adjustmentReason
  ) {
    pending = {
      delta,
      reason: adjustmentReason,
      idempotencyKey: props.createRequestKey(),
    };
  }
  saving.value = true;
  adjustmentError.value = "";
  try {
    const result = responseData<{
      remainingCredits: number;
      repeated: boolean;
    }>(await api.post(`${memberPath}/analysis-credit-adjustments`, pending));
    if (
      !result ||
      !Number.isSafeInteger(result.remainingCredits) ||
      result.remainingCredits < 0
    ) {
      throw new Error("调整结果暂未确认，请重试");
    }
    if (disposed) return;
    remainingCredits.value = result.remainingCredits;
    balanceError.value = "";
    pending = undefined;
    amount.value = undefined;
    reason.value = "";
    editing.value = false;
    ElMessage.success(
      result.repeated ? "已确认本次次数调整" : "AI 分析次数已调整",
    );
  } catch (error) {
    if (disposed) return;
    adjustmentError.value = readableError(error);
    await loadBalance();
  } finally {
    if (!disposed) saving.value = false;
  }
}

onMounted(loadBalance);
onBeforeUnmount(() => {
  disposed = true;
});
</script>

<template>
  <el-form-item label="AI 分析次数">
    <el-space wrap>
      <strong v-if="remainingCredits !== undefined"
        >{{ remainingCredits }} 次</strong
      >
      <span v-else-if="loading" role="status">读取中…</span>
      <el-button
        v-if="balanceError"
        :disabled="saving"
        :loading="loading"
        text
        @click="loadBalance"
        >重试读取</el-button
      >
      <el-button
        v-if="remainingCredits !== undefined && !editing"
        plain
        size="small"
        @click="editing = true"
        >调整次数</el-button
      >
    </el-space>
    <el-alert
      v-if="balanceError"
      type="error"
      :title="balanceError"
      :closable="false"
      show-icon
    />
  </el-form-item>
  <template v-if="editing">
    <el-form-item label="调整方式">
      <el-radio-group v-model="direction" :disabled="saving">
        <el-radio-button value="increase">增加</el-radio-button>
        <el-radio-button value="decrease">扣减</el-radio-button>
      </el-radio-group>
    </el-form-item>
    <el-form-item label="调整次数">
      <el-input-number
        v-model="amount"
        :min="1"
        :max="2147483647"
        :precision="0"
        :disabled="saving"
        controls-position="right"
        placeholder="输入次数"
      />
    </el-form-item>
    <el-form-item label="调整原因">
      <el-input
        v-model="reason"
        :disabled="saving"
        :maxlength="200"
        placeholder="填写原因（至少 2 字）"
      />
    </el-form-item>
    <el-form-item>
      <el-space wrap>
        <el-button :disabled="saving" @click="editing = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!canSubmit || loading"
          :loading="saving"
          @click="adjustCredits"
        >
          {{ direction === "increase" ? "确认增加" : "确认扣减" }}
        </el-button>
      </el-space>
      <el-alert
        v-if="adjustmentError"
        type="error"
        :title="adjustmentError"
        :closable="false"
        show-icon
      />
    </el-form-item>
  </template>
</template>

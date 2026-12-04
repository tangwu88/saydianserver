<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api, readableError, responseData } from "../api";
const enabled = ref(false),
  allShops = ref(false),
  shopText = ref(""),
  startAt = ref(""),
  updatedAt = ref<string | null>(null),
  busy = ref(false),
  error = ref(""),
  status = ref<Record<string, any>>({}),
  logs = ref<Record<string, any>[]>([]),
  total = ref(0),
  page = ref(1);
const labels: Record<string, string> = {
  GIFT_ERP_HOLD: "售后冻结",
  GIFT_ERP_RELEASE: "解除本单冻结",
  GIFT_ERP_VOID: "售后收货作废",
  GIFT_ERP_REVIEW: "待人工核对",
  GIFT_ERP_CONFIG: "配置变更",
};
const stamp = (value: unknown) =>
  value ? new Date(String(value)).toLocaleString() : "尚未检查";
async function loadLogs() {
  const value = responseData<any>(
    await api.get("/commerce-gift-erp/logs", { params: { page: page.value } }),
  );
  logs.value = value.items;
  total.value = value.total;
}
async function load() {
  busy.value = true;
  error.value = "";
  try {
    const value = responseData<any>(await api.get("/commerce-gift-erp"));
    status.value = value;
    enabled.value = value.config.enabled;
    allShops.value = value.config.allShops === true;
    shopText.value = value.config.shopIds.join("\n");
    startAt.value = value.config.startAt;
    updatedAt.value = value.updatedAt;
    await loadLogs();
  } catch (cause) {
    error.value = readableError(cause);
  } finally {
    busy.value = false;
  }
}
async function save() {
  if (busy.value) return;
  const parts =
    !allShops.value && shopText.value.trim()
      ? shopText.value.trim().split(/[\s,，、;；]+/)
      : [];
  if (parts.some((x) => !/^\d+$/.test(x))) {
    ElMessage.error("店铺编号只能填写正整数");
    return;
  }
  try {
    await ElMessageBox.confirm(
      enabled.value
        ? "启用后，监听范围内的售后申请会冻结关联兑换卡，售后确认收货即作废，不等待平台退款成功。已兑换订单保留，仍需单独处理履约。确认启用？"
        : "暂停监听不会自动解冻已有卡片，恢复监听后继续核对售后。确认保存？",
      "保存售后自动处理设置",
    );
  } catch {
    return;
  }
  busy.value = true;
  try {
    await api.put("/commerce-gift-erp", {
      enabled: enabled.value,
      allShops: allShops.value,
      shopIds: parts.map(Number),
      startAt: startAt.value,
      expectedUpdatedAt: updatedAt.value,
    });
    ElMessage.success("设置已保存");
    await load();
  } catch (cause) {
    ElMessage.error(readableError(cause));
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>

<template>
  <section aria-label="聚水潭售后联动" v-loading="busy">
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-alert
      title="售后申请先冻结，售后确认收货即作废，不等待平台退款成功。尚未收货且撤销或拒绝时解除本单冻结；已确认关联兑换卡但处理异常的记录进入人工核对。"
      type="info"
      :closable="false"
      show-icon
    />
    <p class="muted">
      仅展示已核实关联本平台兑换卡的售后及配置日志，其他商品不计入列表和待人工核对数量。
    </p>
    <el-form label-position="top" class="erp-form">
      <el-form-item label="自动监听聚水潭售后"
        ><el-switch v-model="enabled"
      /></el-form-item>
      <el-form-item label="监听范围">
        <el-radio-group v-model="allShops">
          <el-radio :value="true">全部店铺（含线下及后续新增）</el-radio>
          <el-radio :value="false">指定店铺</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item v-if="!allShops" label="监听店铺编号"
        ><el-input
          v-model="shopText"
          type="textarea"
          :rows="3"
          placeholder="一行一个聚水潭店铺编号，最多20个"
      /></el-form-item>
      <el-form-item label="监听起始时间"
        ><el-input
          v-model="startAt"
          placeholder="ISO时间，如2026-12-03T00:00:00+08:00"
      /></el-form-item>
      <p class="muted">
        全部店铺自动覆盖新增店铺。开始同步后，起始时间和已有范围保留，可扩大范围；暂停不会自动解冻卡片。已兑换卡的原订单与记录始终保留，需另行核对履约。
      </p>
      <el-button type="primary" :disabled="busy" @click="save"
        >保存设置</el-button
      >
      <el-button :disabled="busy" @click="load">刷新状态</el-button>
    </el-form>
    <p>
      最近检查：{{ stamp(status.lastCheckedAt) }} · 待人工核对：{{
        status.pendingReview ?? 0
      }}
    </p>
    <el-alert
      v-if="status.lastError"
      :title="status.lastError"
      type="warning"
      :closable="false"
    />
    <h3>兑换卡关联售后日志</h3>
    <el-table :data="logs" empty-text="暂无处理记录" style="width: 100%">
      <el-table-column label="时间" width="180"
        ><template #default="{ row }">{{
          stamp(row.createdAt)
        }}</template></el-table-column
      >
      <el-table-column label="操作" width="140"
        ><template #default="{ row }">{{
          labels[row.action] || row.action
        }}</template></el-table-column
      >
      <el-table-column label="卡号" width="130"
        ><template #default="{ row }">{{
          row.afterJson?.cardNos?.join("、") || row.afterJson?.cardNo || "—"
        }}</template></el-table-column
      >
      <el-table-column label="售后单" width="150"
        ><template #default="{ row }">{{
          row.afterJson?.asId || row.afterJson?.caseKey || "—"
        }}</template></el-table-column
      >
      <el-table-column label="原订单号" min-width="160"
        ><template #default="{ row }">{{
          row.afterJson?.orderNo || "—"
        }}</template></el-table-column
      >
      <el-table-column label="结果" min-width="240"
        ><template #default="{ row }"
          >{{
            row.afterJson?.message ||
            (row.afterJson?.status
              ? `${row.beforeJson?.status || ""} → ${row.afterJson.status}`
              : "设置已保存")
          }}<span v-if="row.afterJson?.redeemedOrderPreserved"
            >；原兑换订单保留，请核对履约</span
          ></template
        ></el-table-column
      >
    </el-table>
    <el-pagination
      v-model:current-page="page"
      :page-size="20"
      :total="total"
      layout="prev,pager,next,total"
      @current-change="
        loadLogs().catch((cause) => ElMessage.error(readableError(cause)))
      "
    />
  </section>
</template>
<style scoped>
.erp-form {
  max-width: 640px;
  margin: 20px 0;
}
.muted {
  color: #657184;
  line-height: 1.7;
}
</style>

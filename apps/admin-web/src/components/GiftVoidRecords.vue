<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, readableError, responseData } from "../api";
const q = ref(""),
  source = ref(""),
  page = ref(1),
  total = ref(0),
  rows = ref<Record<string, any>[]>([]),
  loading = ref(false),
  error = ref("");
let generation = 0;
async function load(reset = false) {
  if (reset) page.value = 1;
  const current = ++generation;
  loading.value = true;
  error.value = "";
  rows.value = [];
  try {
    const result = responseData<{
      items: Record<string, any>[];
      total: number;
    }>(
      await api.get("/commerce-gift-erp/void-records", {
        params: { q: q.value.trim(), source: source.value, page: page.value },
      }),
    );
    if (current === generation) {
      rows.value = result.items;
      total.value = result.total;
    }
  } catch (cause) {
    if (current === generation) {
      error.value = readableError(cause);
      total.value = 0;
    }
  } finally {
    if (current === generation) loading.value = false;
  }
}
onMounted(() => load());
const statusLabels: Record<string, string> = {
  DRAFT: "未启用",
  ACTIVE: "可兑换",
  FROZEN: "售后冻结",
  REDEEMED: "已兑换",
  EXPIRED: "已过期",
  VOID: "已作废",
};
const stamp = (value: unknown) =>
  value ? new Date(String(value)).toLocaleString() : "—";
</script>
<template>
  <section aria-label="兑换卡作废记录">
    <el-alert
      title="包含手动作废与聚水潭售后收货自动作废的记录。记录只读保留，重复同步不会重复作废；原兑换订单不会在这里被删除或取消。"
      type="info"
      :closable="false"
      show-icon
    />
    <div class="void-filters">
      <el-input
        v-model="q"
        placeholder="卡号、订单号、ERP内部订单号或售后单号"
        maxlength="80"
        clearable
        @keyup.enter="load(true)"
      />
      <el-select
        v-model="source"
        placeholder="全部来源"
        clearable
        @change="load(true)"
        ><el-option label="手动作废" value="MANUAL" /><el-option
          label="售后收货自动作废"
          value="ERP"
      /></el-select>
      <el-button type="primary" :loading="loading" @click="load(true)"
        >查询作废记录</el-button
      >
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table
      :data="rows"
      v-loading="loading"
      empty-text="暂无作废记录"
      style="width: 100%"
    >
      <el-table-column prop="cardNo" label="兑换卡号" width="125" />
      <el-table-column label="作废时间" width="185"
        ><template #default="{ row }">{{
          stamp(row.voidedAt)
        }}</template></el-table-column
      >
      <el-table-column label="作废来源" width="155"
        ><template #default="{ row }"
          ><el-tag :type="row.source === 'ERP' ? 'warning' : 'info'">{{
            row.source === "ERP" ? "售后收货自动作废" : "手动作废"
          }}</el-tag></template
        ></el-table-column
      >
      <el-table-column prop="reason" label="作废原因" min-width="230" />
      <el-table-column label="原订单" min-width="190"
        ><template #default="{ row }"
          ><div>{{ row.orderNo || "—" }}</div>
          <small v-if="row.erpOrderId"
            >ERP内部单号：{{ row.erpOrderId }}</small
          ></template
        ></el-table-column
      >
      <el-table-column label="聚水潭售后单号" width="170"
        ><template #default="{ row }">{{
          row.afterSaleId || "—"
        }}</template></el-table-column
      >
      <el-table-column prop="operatorName" label="操作人" width="140" />
      <el-table-column label="作废前状态" width="130"
        ><template #default="{ row }">{{
          statusLabels[row.beforeStatus] || row.beforeStatus || "—"
        }}</template></el-table-column
      >
      <el-table-column label="关联兑换订单" width="190"
        ><template #default="{ row }">{{
          row.redeemedOrderPreserved ? "原订单保留，请核对履约" : "—"
        }}</template></el-table-column
      >
    </el-table>
    <el-pagination
      v-model:current-page="page"
      :page-size="20"
      :total="total"
      layout="prev,pager,next,total"
      @current-change="load()"
    />
  </section>
</template>
<style scoped>
.void-filters {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin: 20px 0;
}
.void-filters .el-input {
  max-width: 440px;
}
.void-filters .el-select {
  width: 210px;
}
small {
  color: #657184;
}
</style>

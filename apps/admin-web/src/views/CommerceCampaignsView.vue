<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api, readableError, responseData } from "../api";
import CampaignProductPicker, { type CampaignSku as Sku } from "../components/CampaignProductPicker.vue";
type Rule = {
  sku: Sku;
  price: number;
  minimum: number;
  maximum: number;
  quota: number;
  used: number;
};
type Campaign = {
  id: string;
  name: string;
  enabled: boolean;
  version: number;
  startsAt: string;
  endsAt: string;
  offers: (Omit<Rule, "price"> & { priceCents: number })[];
};
const path = "/commerce-campaigns";
const rows = ref<Campaign[]>([]),
  rules = ref<Rule[]>([]);
const picking = ref(false);
const editing = ref<Campaign | null>(null),
  name = ref(""),
  dates = ref<[Date, Date] | null>(null),
  dialog = ref(false),
  busy = ref(false);
const skuLabel = (s: Sku) =>
  [s.product.displayName || s.product.name, s.specification, s.erpSkuId]
    .filter(Boolean)
    .join(" · ");
const stage = (c: Campaign) =>
  !c.enabled
    ? "已停止"
    : Date.now() < Date.parse(c.startsAt)
      ? "待开始"
      : Date.now() >= Date.parse(c.endsAt)
        ? "已结束"
        : "进行中";
async function load() {
  try {
    rows.value = responseData<Campaign[]>(await api.get(path));
  } catch (e) {
    ElMessage.error(readableError(e));
  }
}
function open(c?: Campaign) {
  editing.value = c || null;
  name.value = c?.name || "";
  dates.value = c ? [new Date(c.startsAt), new Date(c.endsAt)] : null;
  rules.value =
    c?.offers.map((o) => ({ ...o, price: o.priceCents / 100 })) || [];
  dialog.value = true;
}
function add(skus: Sku[]) {
  const ids = new Set(rules.value.map(rule => rule.sku.id));
  for (const sku of skus) {
    if (ids.has(sku.id)) continue;
    ids.add(sku.id);
    rules.value.push({
      sku,
      price: sku.salePriceCents / 100,
      minimum: 1,
      maximum: 1,
      quota: Math.max(1, sku.stock),
      used: 0,
    });
  }
  picking.value = false;
}
async function save() {
  if (!name.value.trim() || !dates.value || !rules.value.length)
    return ElMessage.warning("请填写活动名称、起止时间并添加规格");
  if (editing.value && stage(editing.value) === "已结束" && dates.value[1].getTime() > Date.now()) {
    try {
      await ElMessageBox.confirm("新的结束时间在未来，保存后活动将按新时段生效。", "确认调整活动时间");
    } catch { return; }
  }
  busy.value = true;
  try {
    const data = {
      name: name.value.trim(),
      startsAt: dates.value[0].toISOString(),
      endsAt: dates.value[1].toISOString(),
      offers: rules.value.map((o) => ({
        skuId: o.sku.id,
        priceCents: Math.round(o.price * 100),
        minimum: o.minimum,
        maximum: o.maximum,
        quota: o.quota,
      })),
    };
    if (editing.value) await api.patch(path + "/" + editing.value.id, { ...data, version: editing.value.version });
    else await api.post(path, data);
    dialog.value = false;
    await load();
    ElMessage.success("活动已保存");
  } catch (e) {
    ElMessage.error(readableError(e));
  } finally {
    busy.value = false;
  }
}
async function stop(c: Campaign) {
  try {
    await ElMessageBox.confirm(
      "停止后将结束本活动，已创建的订单保留成交价格。",
      "停止活动",
    );
  } catch {
    return;
  }
  try {
    await api.post(path + "/" + c.id + "/stop");
    await load();
  } catch (e) {
    ElMessage.error(readableError(e));
  }
}
onMounted(load);
</script>
<template>
  <section class="campaigns">
    <header>
      <h1>活动管理</h1>
      <div><el-button @click="load">刷新</el-button><el-button type="primary" @click="open()">新建限时限量购</el-button></div>
    </header>
    <el-table :data="rows" empty-text="暂无商城活动">
      <el-table-column type="expand"
        ><template #default="{ row }"
          ><el-table :data="row.offers">
            <el-table-column label="商品规格" min-width="220"
              ><template #default="{ row: o }">{{
                skuLabel(o.sku)
              }}</template></el-table-column
            >
            <el-table-column label="活动价"
              ><template #default="{ row: o }"
                >¥{{ (o.priceCents / 100).toFixed(2) }}</template
              ></el-table-column
            >
            <el-table-column label="已占用 / 总库存"
              ><template #default="{ row: o }"
                >{{ o.used }} / {{ o.quota }}</template
              ></el-table-column
            >
            <el-table-column label="每单件数"
              ><template #default="{ row: o }"
                >{{ o.minimum }} – {{ o.maximum }}</template
              ></el-table-column
            >
          </el-table></template
        ></el-table-column
      >
      <el-table-column prop="name" label="活动名称" /><el-table-column
        label="类型"
        >限时限量购</el-table-column
      >
      <el-table-column label="活动时间" min-width="220"
        ><template #default="{ row }"
          >{{ new Date(row.startsAt).toLocaleString() }} 至
          {{ new Date(row.endsAt).toLocaleString() }}</template
        ></el-table-column
      >
      <el-table-column label="状态"
        ><template #default="{ row }">{{
          stage(row)
        }}</template></el-table-column
      >
      <el-table-column label="操作"
        ><template #default="{ row }">
          <el-button link @click="open(row)"
            >编辑</el-button
          >
          <el-button
            v-if="['待开始', '进行中'].includes(stage(row))"
            link
            type="danger"
            @click="stop(row)"
            >停止</el-button
          >
        </template></el-table-column
      >
    </el-table>
    <el-dialog
      v-model="dialog"
      :title="editing ? '编辑限时限量购' : '新建限时限量购'"
      width="min(1080px,95vw)"
    >
      <el-form label-position="top">
        <el-form-item label="适用范围">赛电商城全渠道 · 全部用户</el-form-item>
        <el-alert v-if="editing" :closable="false" type="info"
          :title="editing.enabled ? '新规则按活动时间生效，已下单商品保留成交价。' : '此活动已停止，保存后仍保持停止状态。'" />
        <el-form-item label="活动名称"
          ><el-input v-model="name" maxlength="80"
        /></el-form-item>
        <el-form-item label="活动时间"
          ><el-date-picker
            v-model="dates"
            type="datetimerange"
            start-placeholder="开始时间"
            end-placeholder="结束时间"
        /></el-form-item>
        <el-form-item label="活动商品">
          <el-button type="primary" plain @click="picking = true">选择商品</el-button>
          <span class="selected-count">已添加 {{ rules.length }} 个规格</span>
        </el-form-item>
        <CampaignProductPicker v-if="picking && dialog"
          :existing-ids="rules.map(rule => rule.sku.id)" @close="picking = false" @add="add" />
        <el-table :data="rules" empty-text="尚未添加规格">
          <el-table-column label="商品 / 规格" min-width="180"
            ><template #default="{ row }"
              >{{ skuLabel(row.sku)
              }}<small
                >在售价 ¥{{ (row.sku.salePriceCents / 100).toFixed(2) }} ·
                商品库存 {{ row.sku.stock }}<template v-if="editing"> · 活动已占用 {{ row.used }} 件</template></small
              ></template
            ></el-table-column
          >
          <el-table-column label="活动价（元）" width="138"
            ><template #default="{ row }"
              ><el-input-number
                v-model="row.price"
                :precision="2"
                :min="0.01"
                :max="editing && (!editing.enabled || stage(editing) === '已结束') ? undefined : row.sku.salePriceCents / 100"
                :controls="false" /></template
          ></el-table-column>
          <el-table-column label="活动总库存" width="120"
            ><template #default="{ row }"
              ><el-input-number
                v-model="row.quota"
                :precision="0"
                :min="Math.max(1, row.used)"
                :controls="false" /></template
          ></el-table-column>
          <el-table-column label="每单最少" width="100"
            ><template #default="{ row }"
              ><el-input-number
                v-model="row.minimum"
                :precision="0"
                :min="1"
                :max="99"
                :controls="false" /></template
          ></el-table-column>
          <el-table-column label="每单最多" width="100"
            ><template #default="{ row }"
              ><el-input-number
                v-model="row.maximum"
                :precision="0"
                :min="row.minimum"
                :max="99"
                :controls="false" /></template
          ></el-table-column>
          <el-table-column width="74"
            ><template #default="{ $index }"
              ><el-button link @click="rules.splice($index, 1)"
                >移除</el-button
              ></template
            ></el-table-column
          >
        </el-table>
      </el-form>
      <template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" :loading="busy" @click="save"
          >保存活动</el-button
        ></template
      >
    </el-dialog>
  </section>
</template>
<style scoped>
.campaigns {
  padding: 20px;
  background: white;
  border-radius: 14px;
}
.campaigns header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.campaigns h1 {
  margin: 0;
}
.campaigns small {
  display: block;
  color: #586675;
}
.el-input-number {
  width: 100%;
}
.selected-count { margin-left: 12px; color: var(--el-text-color-secondary); }
</style>

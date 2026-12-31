<script lang="ts">
type Variant = {
  id: string;
  erpSkuId: string;
  specification: string | null;
  salePriceCents: number;
  stock: number;
};
type Product = {
  id: string;
  name: string;
  displayName: string | null;
  erpItemId: string;
  skus: Variant[];
};
export type CampaignSku = Variant & { product: Pick<Product, "name" | "displayName"> };
</script>
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { api, readableError, responseData } from "../api";

const props = defineProps<{ existingIds: string[] }>();
const emit = defineEmits<{ close: []; add: [skus: CampaignSku[]] }>();
const existing = computed(() => new Set(props.existingIds));
const pending = ref(new Map<string, CampaignSku>());
const items = ref<Product[]>([]);
const page = ref(1), pageSize = ref(12), total = ref(0);
const input = ref(""), query = ref(""), error = ref(""), loading = ref(false);
let request = 0;

async function load(next: number) {
  const ticket = ++request;
  loading.value = true;
  error.value = "";
  page.value = next;
  try {
    const result = responseData<{ items: Product[]; total: number; pageSize: number }>(
      await api.get("/commerce-campaigns/products", { params: { q: query.value, page: next } }),
    );
    if (request !== ticket) return;
    items.value = result.items;
    total.value = result.total;
    pageSize.value = result.pageSize;
  } catch (e) {
    if (request === ticket) error.value = readableError(e);
  } finally {
    if (request === ticket) loading.value = false;
  }
}
function search() {
  query.value = input.value.trim();
  void load(1);
}
function checked(id: string) {
  return existing.value.has(id) || pending.value.has(id);
}
function toggle(product: Product, variants: Variant[], select: boolean) {
  const editable = variants.filter(s => !existing.value.has(s.id));
  const additions = editable.filter(s => !pending.value.has(s.id));
  if (select && existing.value.size + pending.value.size + additions.length > 200) {
    ElMessage.warning("一个活动最多添加 200 个规格，请分项勾选");
    return;
  }
  for (const sku of editable) {
    if (select) pending.value.set(sku.id, { ...sku, product: { name: product.name, displayName: product.displayName } });
    else pending.value.delete(sku.id);
  }
}
onMounted(() => load(1));
</script>

<template>
  <el-dialog :model-value="true" title="选择活动商品" width="min(820px, 94vw)"
    append-to-body align-center @close="emit('close')">
    <form class="picker-search" @submit.prevent="search">
      <el-input v-model="input" aria-label="搜索商品或规格" maxlength="100" clearable
        placeholder="商品名称、商品编码、规格名称或 SKU 编码" @clear="search" />
      <el-button native-type="submit">搜索</el-button>
    </form>
    <div v-loading="loading" class="picker-results" :aria-busy="loading">
      <template v-if="!loading">
        <el-result v-if="error" title="商品读取失败" :sub-title="error">
          <template #extra><el-button @click="load(page)">重试</el-button></template>
        </el-result>
        <el-empty v-else-if="!items.length" :description="query ? '没有找到匹配的商品或规格' : '暂无可选商品'" />
        <details v-for="p in items" v-else :key="p.id" class="product" :open="items.length === 1">
          <summary>
            <span class="disclosure" aria-hidden="true">›</span>
            <span class="product-name"><strong>{{ p.displayName || p.name }}</strong><small>商品编码 {{ p.erpItemId }}</small></span>
            <span class="count">{{ p.skus.filter(s => checked(s.id)).length }} / {{ p.skus.length }} 个规格</span>
          </summary>
          <div class="variant-head">
            <el-checkbox :model-value="p.skus.every(s => checked(s.id))"
              :indeterminate="p.skus.some(s => checked(s.id)) && !p.skus.every(s => checked(s.id))"
              :disabled="p.skus.every(s => existing.has(s.id))"
              @change="toggle(p, p.skus, $event === true)">全选规格</el-checkbox>
            <span>在售价</span><span>库存</span>
          </div>
          <div v-for="sku in p.skus" :key="sku.id" class="variant">
            <el-checkbox :model-value="checked(sku.id)" :disabled="existing.has(sku.id)"
              @change="toggle(p, [sku], $event === true)">
              <span>{{ sku.specification || '默认规格' }}</span>
              <small>{{ sku.erpSkuId }}{{ existing.has(sku.id) ? ' · 已添加' : '' }}</small>
            </el-checkbox>
            <span>¥{{ (sku.salePriceCents / 100).toFixed(2) }}</span><span>{{ sku.stock }}</span>
          </div>
        </details>
      </template>
    </div>
    <el-pagination v-if="!error && total > pageSize" class="pages" :current-page="page" :page-size="pageSize"
      :total="total" :pager-count="5" layout="prev, pager, next" @current-change="load" />
    <template #footer>
      <el-button @click="emit('close')">取消</el-button>
      <el-button type="primary" :disabled="!pending.size" @click="emit('add', Array.from(pending.values()))">
        添加所选规格（{{ pending.size }}）
      </el-button>
    </template>
  </el-dialog>
</template>
<style scoped>
.picker-search, summary { display: flex; align-items: center; gap: 12px; }
.picker-results { min-height: 120px; max-height: 52vh; overflow: auto; margin-top: 14px; }
.product { border-bottom: 1px solid var(--el-border-color-light); }
summary { cursor: pointer; list-style: none; padding: 12px 8px; }
summary::-webkit-details-marker { display: none; }
.disclosure { font-size: 22px; color: var(--el-text-color-secondary); }
details[open] .disclosure { transform: rotate(90deg); }
.product-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
small { display: block; font-size: 12px; color: var(--el-text-color-secondary); }
.count { color: var(--el-text-color-secondary); white-space: nowrap; }
.variant, .variant-head { display: grid; grid-template-columns: minmax(0, 1fr) minmax(65px, 16%) minmax(42px, 12%); gap: 8px; align-items: center; padding: 9px 12px; }
.variant-head { background: var(--el-fill-color-light); }
.variant { border-top: 1px solid var(--el-border-color-lighter); }
.variant > span, .variant-head > span { text-align: right; font-variant-numeric: tabular-nums; }
.variant :deep(.el-checkbox) { height: auto; min-height: 30px; margin: 0; white-space: normal; }
.variant :deep(.el-checkbox__label) { overflow-wrap: anywhere; }
.pages { justify-content: center; margin-top: 12px; }
</style>

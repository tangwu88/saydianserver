import {
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { IntegrationState, Prisma, ProductStatus } from "@prisma/client";
import {
  deferredStockItems,
  markPaymentStockItems,
} from "../commerce/commerce-payment-stock";
import { createHash } from "node:crypto";
import { safeObject } from "../common/crypto";
import { markIntegrationVerified } from "../common/integration-health";
import { IntegrationSecretsService } from "../common/integration-secrets.service";
import { PrismaService } from "../common/prisma.service";

// Only controlled admin diagnostics can bypass the generic exception message.
class JushuitanUnavailableException extends ServiceUnavailableException {
  constructor(message: string) {
    super({ message, errorKey: "jushuitan_unavailable" });
  }
}

type JushuitanSettings = {
  apiBase: string;
  appKey: string;
  appSecret: string;
  accessToken: string;
  skuOperation: string;
  inventoryOperation: string;
};

export type JushuitanProduct = {
  erpItemId: string;
  erpSkuId: string;
  name: string;
  shortName: string | null;
  brand: string | null;
  specification: string | null;
  barcode: string | null;
  image: string | null;
  gallery: string[];
  tags: string[];
  salePriceCents: number;
  marketPriceCents: number | null;
  costPriceCents: number | null;
  weightGrams: number | null;
  enabled: boolean;
  modifiedAt: Date | null;
};

const PRODUCT_FIELDS = [
  "sku_id",
  "i_id",
  "name",
  "short_name",
  "sale_price",
  "cost_price",
  "purchase_price",
  "properties_value",
  "properties_name",
  "color",
  "c_id",
  "category",
  "pic_big",
  "pic",
  "pics",
  "enabled",
  "weight",
  "market_price",
  "brand",
  "supplier_id",
  "supplier_name",
  "modified",
  "sku_code",
  "sku_codes",
  "supplier_sku_id",
  "supplier_i_id",
  "vc_name",
  "sku_type",
  "creator",
  "created",
  "remark",
  "item_type",
  "stock_disabled",
  "unit",
  "shelf_life",
  "labels",
  "production_licence",
  "l",
  "w",
  "h",
  "is_series_number",
  "stock_type",
  "autoid",
  "batch_enabled",
  "bin",
  "other_bin",
  "min_qty",
  "max_qty",
  "overflow_qty",
  "pack_qty",
  "pack_volume",
  "productionbatch_format",
  ...Array.from({ length: 10 }, (_, index) => `other_price_${index + 1}`),
  ...Array.from({ length: 10 }, (_, index) => `other_${index + 1}`),
] as const;

const INVENTORY_FIELDS = [
  "sku_id",
  "i_id",
  "name",
  "qty",
  "avl_qty",
  "order_lock",
  "pick_lock",
  "virtual_qty",
  "purchase_qty",
  "return_qty",
  "in_qty",
  "defective_qty",
  "modified",
  "min_qty",
  "max_qty",
  "lock_qty",
  "customize_qty_1",
  "customize_qty_2",
  "customize_qty_3",
  "allocate",
] as const;

export async function importJushuitanProductBySku(
  prisma: PrismaService,
  integrationSecrets: IntegrationSecretsService,
  input: unknown,
) {
  return withJushuitanDiagnostics(prisma, () =>
    performJushuitanProductImport(prisma, integrationSecrets, input),
  );
}

export async function syncJushuitanInventory(
  prisma: PrismaService,
  integrationSecrets: IntegrationSecretsService,
) {
  try {
    return await withJushuitanDiagnostics(prisma, () =>
      performJushuitanInventorySync(prisma, integrationSecrets),
    );
  } catch (error) {
    if (error instanceof HttpException) throw error;
    // Only expose a structured Prisma code, never a database message or URL.
    const code = (error as { code?: unknown } | null)?.code;
    const diagnostic =
      typeof code === "string" && /^P\d{4}$/.test(code)
        ? `（数据库错误码 ${code}）`
        : "";
    throw new InternalServerErrorException({
      errorKey: "inventory_sync_internal",
      message: `本站库存同步执行失败${diagnostic}；请联系管理员核查本次请求，勿将其视为同步成功`,
    });
  }
}

async function withJushuitanDiagnostics<T>(
  prisma: PrismaService,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof JushuitanUnavailableException) {
      try {
        await prisma.integrationConfig.updateMany({
          where: { key: "jushuitan" },
          data: { lastCheckedAt: new Date(), lastError: error.message },
        });
      } catch {
        // Health metadata is best effort and must not replace the real failure.
      }
    }
    throw error;
  }
}

async function performJushuitanProductImport(
  prisma: PrismaService,
  integrationSecrets: IntegrationSecretsService,
  input: unknown,
) {
  const requestedSku = String(safeObject(input).sku ?? "").trim();
  if (!requestedSku) throw new BadRequestException("请填写 ERP SKU");
  if (requestedSku.length > 100 || /[,\r\n]/.test(requestedSku)) {
    throw new BadRequestException("ERP SKU 格式无效，请一次只查询一个商品编码");
  }

  const settings = await jushuitanSettings(prisma, integrationSecrets);
  try {
    const productResponse = await callJushuitan(
      settings,
      settings.skuOperation,
      {
        sku_ids: requestedSku,
        page_index: 1,
        page_size: 20,
        ...(settings.skuOperation.startsWith("/")
          ? { flds: "purchase_price,pics", loadSkuBin: true }
          : {}),
      },
    );
    const initialProductRows = jushuitanRows(productResponse);
    const productRow = exactSkuRow(initialProductRows, requestedSku);
    if (!productRow) {
      await markIntegrationVerified(prisma, "jushuitan");
      throw new NotFoundException(`聚水潭未找到 SKU：${requestedSku}`);
    }
    const requestedProduct = mapJushuitanProduct(productRow);
    const spuRows = await queryJushuitanSpuRows(
      settings,
      requestedProduct.erpItemId,
    );
    const familyRows = uniqueSkuRows(
      [...initialProductRows, ...spuRows].filter(
        (row) => itemId(row) === requestedProduct.erpItemId,
      ),
    );
    const mappedProducts = familyRows.map(mapJushuitanProduct);
    if (!mappedProducts.some((item) => sameSku(item.erpSkuId, requestedSku))) {
      throw new JushuitanUnavailableException(
        "聚水潭款式查询未返回刚才定位的 SKU；本次没有导入，请稍后重试",
      );
    }

    const inventoryRows = await queryJushuitanInventoryRows(
      settings,
      mappedProducts.map((item) => item.erpSkuId),
    );
    const inventoryBySku = new Map(
      inventoryRows.map((row) => [normalizedSku(row), row]),
    );
    const missingInventory = mappedProducts.filter(
      (item) => !inventoryBySku.has(item.erpSkuId.toLowerCase()),
    );
    const stockBySku = new Map(
      mappedProducts.map((item) => {
        const inventory = inventoryBySku.get(item.erpSkuId.toLowerCase());
        // Import-only policy: a successful complete query may omit zero-stock SKUs.
        return [item.erpSkuId, inventory ? inventoryStock(inventory) : 0] as const;
      }),
    );
    await markIntegrationVerified(prisma, "jushuitan");

    const saved = await prisma.$transaction(async (tx) => {
      const existingProduct = await tx.commerceProduct.findUnique({
        where: { erpItemId: requestedProduct.erpItemId },
      });
      if (existingProduct && existingProduct.source !== "ERP") {
        throw new ConflictException(
          "ERP 款式编码与本地商品冲突，请先核对商品编码",
        );
      }
      for (const mapped of mappedProducts) {
        const existingSku = await tx.commerceSku.findUnique({
          where: { erpSkuId: mapped.erpSkuId },
          include: {
            product: { select: { source: true, erpItemId: true } },
          },
        });
        if (
          existingSku &&
          (existingSku.product.source !== "ERP" ||
            existingSku.product.erpItemId !== mapped.erpItemId)
        ) {
          throw new ConflictException(
            `ERP SKU ${mapped.erpSkuId} 与其他本地商品规格冲突，请先核对 SKU`,
          );
        }
      }

      const product = await tx.commerceProduct.upsert({
        where: { erpItemId: requestedProduct.erpItemId },
        create: {
          erpItemId: requestedProduct.erpItemId,
          source: "ERP",
          name: requestedProduct.name,
          displayName: requestedProduct.name,
          subtitle: requestedProduct.shortName,
          brand: requestedProduct.brand,
          coverImage: requestedProduct.image,
          gallery: requestedProduct.gallery,
          tags: requestedProduct.tags,
          status: ProductStatus.DRAFT,
          erpModifiedAt: requestedProduct.modifiedAt,
        },
        update: {
          name: requestedProduct.name,
          erpModifiedAt: requestedProduct.modifiedAt,
          ...(existingProduct?.displayName
            ? {}
            : { displayName: requestedProduct.name }),
          ...(existingProduct?.subtitle || !requestedProduct.shortName
            ? {}
            : { subtitle: requestedProduct.shortName }),
          ...(existingProduct?.brand || !requestedProduct.brand
            ? {}
            : { brand: requestedProduct.brand }),
          ...(existingProduct?.coverImage || !requestedProduct.image
            ? {}
            : { coverImage: requestedProduct.image }),
          ...(existingProduct?.gallery.length ||
          !requestedProduct.gallery.length
            ? {}
            : { gallery: requestedProduct.gallery }),
          ...(existingProduct?.tags.length || !requestedProduct.tags.length
            ? {}
            : { tags: requestedProduct.tags }),
        },
      });
      for (const mapped of mappedProducts) {
        const skuData = {
          productId: product.id,
          erpItemId: mapped.erpItemId,
          specification: mapped.specification,
          barcode: mapped.barcode,
          image: mapped.image,
          salePriceCents: mapped.salePriceCents,
          marketPriceCents: mapped.marketPriceCents,
          costPriceCents: mapped.costPriceCents,
          stock: stockBySku.get(mapped.erpSkuId)!,
          weightGrams: mapped.weightGrams,
          erpModifiedAt: mapped.modifiedAt,
        };
        await tx.commerceSku.upsert({
          where: { erpSkuId: mapped.erpSkuId },
          create: { ...skuData, erpSkuId: mapped.erpSkuId, enabled: mapped.enabled },
          // ERP may close an existing SKU, but must never reopen a locally closed one.
          update: { ...skuData, ...(mapped.enabled ? {} : { enabled: false }) },
        });
      }
      await tx.commerceSku.updateMany({
        where: {
          productId: product.id,
          erpSkuId: { notIn: mappedProducts.map((item) => item.erpSkuId) },
        },
        data: { enabled: false, stock: 0 },
      });
      return tx.commerceProduct.findUniqueOrThrow({
        where: { id: product.id },
        include: { skus: true, category: true },
      });
    });

    return {
      ...saved,
      erpLookup: {
        requestedSku,
        erpItemId: requestedProduct.erpItemId,
        skuCount: mappedProducts.length,
        zeroStockSkuIds: missingInventory.map((item) => item.erpSkuId),
        fetchedAt: new Date().toISOString(),
        product: selectedFields(productRow, PRODUCT_FIELDS),
        inventory: selectedFields(
          inventoryBySku.get(requestedProduct.erpSkuId.toLowerCase()) ?? {},
          INVENTORY_FIELDS,
        ),
        products: familyRows.map((row) => selectedFields(row, PRODUCT_FIELDS)),
        inventories: inventoryRows.map((row) =>
          selectedFields(row, INVENTORY_FIELDS),
        ),
      },
    };
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new JushuitanUnavailableException(
      "聚水潭实时查询或商品导入失败；请稍后重试，并检查集成状态或联系管理员",
    );
  }
}

async function performJushuitanInventorySync(
  prisma: PrismaService,
  integrationSecrets: IntegrationSecretsService,
) {
  const skus = await prisma.commerceSku.findMany({
    where: {
      enabled: true,
      erpSkuId: { not: "" },
      product: { source: "ERP", localArchived: false },
    },
    select: {
      id: true,
      productId: true,
      erpSkuId: true,
      stock: true,
      updatedAt: true,
    },
    orderBy: { id: "asc" },
    take: 5001,
  });
  if (skus.length > 5000) {
    throw new BadRequestException({
      errorKey: "inventory_sync_invalid_skus",
      message: "待同步 SKU 超过 5000 个，请联系管理员分批处理",
    });
  }
  if (!skus.length) return { productCount: 0, skuCount: 0, updatedSkuCount: 0, syncedSkuCount: 0, skippedSkuCount: 0, skippedSkuIds: [] as string[] };
  const ids = skus.map((sku) => sku.erpSkuId.trim());
  if (ids.some((id) => !id || /[,\r\n]/.test(id))) {
    throw new BadRequestException({
      errorKey: "inventory_sync_invalid_skus",
      message: "ERP SKU 编码无效，请先核对商品资料",
    });
  }
  const settings = await jushuitanSettings(prisma, integrationSecrets);
  let rows: Record<string, unknown>[];
  const reservationWhere = {
    skuId: { in: skus.map((sku) => sku.id) },
    order: {
      executionOwner: "NEW_SYSTEM" as const,
      status: { in: ["PAID" as const, "WAITING_FULFILLMENT" as const] },
      erpOrderId: null,
      erpStatus: null,
    },
  };
  const reservationSelect = {
    id: true,
    skuId: true,
    quantity: true,
    order: { select: { updatedAt: true } },
  } as const;
  const reservations = await prisma.commerceOrderItem.findMany({
    where: reservationWhere,
    select: reservationSelect,
    orderBy: { id: "asc" },
  });
  const pendingWhere = {
    skuId: { in: skus.map((sku) => sku.id) },
    order: { executionOwner: "NEW_SYSTEM", status: "PENDING_PAYMENT" as const },
  };
  const pendingSelect = { ...reservationSelect, orderId: true } as const;
  const pending = await prisma.commerceOrderItem.findMany({
    where: pendingWhere,
    select: pendingSelect,
    orderBy: { id: "asc" },
  });
  const reserved = new Map<string, number>();
  for (const item of reservations)
    reserved.set(item.skuId, (reserved.get(item.skuId) ?? 0) + item.quantity);
  try {
    rows = await queryJushuitanInventoryRows(settings, ids);
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new JushuitanUnavailableException(
      "聚水潭库存查询失败或连接超时；本次未更新，请稍后重试并检查接口服务器配置",
    );
  }
  const inventory = new Map(rows.map((row) => [normalizedSku(row), row]));
  // A complete successful query may omit individual SKUs. Preserve their stock
  // and historical order policy; only returned rows participate in this sync.
  const skippedSkuIds: string[] = [];
  const updates = skus.flatMap((sku) => {
    const row = inventory.get(sku.erpSkuId.trim().toLowerCase());
    if (!row) {
      skippedSkuIds.push(sku.erpSkuId);
      return [];
    }
    const available = inventoryStock(row);
    const held = reserved.get(sku.id) ?? 0;
    // Paid backorders retain their debt until ERP replenishment; unpaid orders hold nothing.
    return [{ ...sku, newStock: available - held }];
  });
  const syncedIds = new Set(updates.map((sku) => sku.id));
  const syncedPending = pending.filter((item) => syncedIds.has(item.skuId));
  const syncedReservations = reservations.filter((item) => syncedIds.has(item.skuId));
  const syncedPendingWhere = { ...pendingWhere, skuId: { in: [...syncedIds] } };
  const syncedReservationWhere = { ...reservationWhere, skuId: { in: [...syncedIds] } };
  await markIntegrationVerified(prisma, "jushuitan");
  const changed = updates.filter((sku) => sku.newStock !== sku.stock);
  if (updates.length) await prisma.$transaction(
    async (tx) => {
      const orderIds = [
        ...new Set([...syncedPending.map((item) => item.orderId)]),
      ].sort();
      if (orderIds.length)
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id IN (${Prisma.join(orderIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
        );
      const currentPending = await tx.commerceOrderItem.findMany({
        where: syncedPendingWhere,
        select: pendingSelect,
        orderBy: { id: "asc" },
      });
      if (JSON.stringify(currentPending) !== JSON.stringify(syncedPending))
        throw new ConflictException({
          errorKey: "inventory_sync_concurrent_change",
          message: "同步期间待付款订单已变化；本次未更新，请重新同步",
        });
      const currentReservations = await tx.commerceOrderItem.findMany({
        where: syncedReservationWhere,
        select: reservationSelect,
        orderBy: { id: "asc" },
      });
      if (
        JSON.stringify(currentReservations) !== JSON.stringify(syncedReservations)
      ) {
        throw new ConflictException({
          errorKey: "inventory_sync_concurrent_change",
          message: "同步期间订单占用已变化；本次未更新，请重新同步",
        });
      }
      // ERP stock replaces historical checkout holds. Persist that evidence in the
      // same transaction so later payment/cancellation cannot deduct/return twice.
      const deferred = await deferredStockItems(tx, syncedPending);
      const releasedSkuIds = new Set(
        syncedPending
          .filter((item) => !deferred.has(item.id))
          .map((item) => item.skuId),
      );
      for (const orderId of orderIds)
        await markPaymentStockItems(
          tx,
          orderId,
          syncedPending.filter(
            (item) => item.orderId === orderId && !deferred.has(item.id),
          ),
        );
      // Even an unchanged number needs a SKU CAS when releasing a historical
      // hold: policy evidence must not commit against a concurrent stock edit.
      for (const sku of updates.filter(
        (sku) => sku.newStock !== sku.stock || releasedSkuIds.has(sku.id),
      )) {
        const result = await tx.commerceSku.updateMany({
          where: {
            id: sku.id,
            erpSkuId: sku.erpSkuId,
            stock: sku.stock,
            updatedAt: sku.updatedAt,
            enabled: true,
            product: { source: "ERP", localArchived: false },
          },
          data: { stock: sku.newStock },
        });
        if (result.count !== 1) {
          throw new ConflictException({
            errorKey: "inventory_sync_concurrent_change",
            message: "同步期间商品库存或资料已变化；本次未更新，请重新同步",
          });
        }
      }
    },
    { timeout: 10000 },
  );
  return {
    productCount: new Set(skus.map((sku) => sku.productId)).size,
    skuCount: skus.length,
    updatedSkuCount: changed.length,
    syncedSkuCount: updates.length,
    skippedSkuCount: skippedSkuIds.length,
    skippedSkuIds,
  };
}

async function queryJushuitanSpuRows(
  settings: JushuitanSettings,
  erpItemId: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await callJushuitan(settings, settings.skuOperation, {
      i_ids: [erpItemId],
      page_index: page,
      page_size: 100,
      ...(settings.skuOperation.startsWith("/")
        ? { flds: "purchase_price,pics", loadSkuBin: true }
        : {}),
    });
    const pageRows = jushuitanRows(response);
    rows.push(...pageRows);
    if (!hasNextPage(response) || pageRows.length === 0) return rows;
  }
  throw new JushuitanUnavailableException(
    "聚水潭同款 SKU 数量超过安全分页上限；本次没有导入",
  );
}

async function queryJushuitanInventoryRows(
  settings: JushuitanSettings,
  skuIds: string[],
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const deadline = Date.now() + 40000;
  for (let offset = 0; offset < skuIds.length; offset += 100) {
    const batch = skuIds.slice(offset, offset + 100);
    for (let page = 1; page <= 100; page += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new JushuitanUnavailableException(
          "聚水潭库存查询超时；本次未更新，请稍后重试",
        );
      }
      const response = await callJushuitan(
        settings,
        settings.inventoryOperation,
        {
          sku_ids: batch.join(","),
          page_index: page,
          page_size: 100,
          ...(settings.inventoryOperation.startsWith("/")
            ? { has_lock_qty: true }
            : {}),
        },
        Math.min(20000, remaining),
      );
      if (![response.datas, response.inventorys, safeObject(response.data).datas, response.data].some(Array.isArray)) {
        throw new JushuitanUnavailableException("聚水潭库存响应缺少有效数据列表；本次未更新");
      }
      const pageRows = jushuitanRows(response);
      if (pageRows.some((row) => !normalizedSku(row))) {
        throw new JushuitanUnavailableException("聚水潭库存响应缺少规格编码；本次未更新");
      }
      rows.push(...pageRows);
      if (!hasNextPage(response)) break;
      if (pageRows.length === 0 || page === 100) {
        throw new JushuitanUnavailableException(
          "聚水潭库存分页未完整返回；本次未更新",
        );
      }
    }
  }
  return uniqueSkuRows(rows);
}

async function jushuitanSettings(
  prisma: PrismaService,
  integrationSecrets: IntegrationSecretsService,
): Promise<JushuitanSettings> {
  const integration = await prisma.integrationConfig.findUnique({
    where: { key: "jushuitan" },
  });
  if (!integration || integration.state !== IntegrationState.CONFIGURED) {
    throw new JushuitanUnavailableException("聚水潭集成尚未配置并启用");
  }
  const publicConfig = safeObject(integration.publicConfig);
  const paths = safeObject(publicConfig.paths);
  const methods = safeObject(publicConfig.methods);
  let secrets: Record<string, string>;
  try {
    secrets = await integrationSecrets.resolve("jushuitan", {
      appKey: "JUSHUITAN_APP_KEY",
      appSecret: "JUSHUITAN_APP_SECRET",
      accessToken: "JUSHUITAN_ACCESS_TOKEN",
    });
  } catch (error) {
    if (!(error instanceof ServiceUnavailableException)) throw error;
    throw new JushuitanUnavailableException(
      "聚水潭集成密钥暂时无法读取，请联系管理员检查密钥存储和环境配置",
    );
  }
  const appKey = secrets.appKey ?? "";
  const appSecret = secrets.appSecret ?? "";
  const accessToken = secrets.accessToken ?? "";
  if (!appKey || !appSecret || !accessToken) {
    throw new JushuitanUnavailableException(
      "聚水潭 AppKey、AppSecret 或 Access Token 尚未完整配置",
    );
  }
  const skuOperation = configuredOperation(
    methods.sku ?? paths.sku,
    "sku.query",
  );
  const inventoryOperation = configuredOperation(
    methods.inventory ?? paths.inventory,
    skuOperation.startsWith("/") ? "/open/inventory/query" : "inventory.query",
  );
  const apiBase =
    String(publicConfig.apiBase ?? "")
      .trim()
      .replace(/\/$/, "") ||
    (skuOperation.startsWith("/")
      ? "https://openapi.jushuitan.com"
      : "https://open.erp321.com/api/open/query.aspx");
  return {
    apiBase,
    appKey,
    appSecret,
    accessToken,
    skuOperation,
    inventoryOperation,
  };
}

function configuredOperation(value: unknown, fallback: string): string {
  const operation = String(value ?? "").trim();
  return operation || fallback;
}

async function callJushuitan(
  settings: JushuitanSettings,
  operation: string,
  body: unknown,
  timeoutMs = 20000,
): Promise<Record<string, unknown>> {
  let response: Response;
  if (operation.startsWith("/")) {
    const biz = JSON.stringify(body ?? {});
    const params: Record<string, string> = {
      access_token: settings.accessToken,
      app_key: settings.appKey,
      timestamp: String(Math.floor(Date.now() / 1_000)),
      version: "2",
      charset: "utf-8",
      biz,
    };
    params.sign = jushuitanV2Sign(params, settings.appSecret);
    response = await fetch(`${settings.apiBase}${operation}`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } else {
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const url = new URL(settings.apiBase);
    url.searchParams.append("method", operation);
    url.searchParams.append("partnerid", settings.appKey);
    url.searchParams.append("token", settings.accessToken);
    url.searchParams.append("ts", timestamp);
    url.searchParams.append(
      "sign",
      jushuitanGatewaySign(
        operation,
        settings.appKey,
        settings.accessToken,
        timestamp,
        settings.appSecret,
      ),
    );
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  const text = await response.text();
  let result: Record<string, unknown>;
  try {
    result = safeObject(JSON.parse(text));
  } catch {
    throw new JushuitanUnavailableException(
      `聚水潭返回了无法识别的响应（HTTP ${response.status}）`,
    );
  }
  if (
    !response.ok ||
    result.issuccess === false ||
    (result.code !== undefined && Number(result.code) !== 0)
  ) {
    const code = Number(result.code);
    if (code === 190) {
      throw new JushuitanUnavailableException(
        "聚水潭未授权商品或库存查询接口（错误码 190），请先补充接口权限",
      );
    }
    const diagnostic =
      Number.isSafeInteger(code) && code !== 0
        ? `错误码 ${code}`
        : `HTTP ${response.status}`;
    throw new JushuitanUnavailableException(
      `聚水潭接口拒绝请求（${diagnostic}）；请核对接口路径、应用授权及访问令牌有效期`,
    );
  }
  return { ...safeObject(result.data), ...result };
}

export function jushuitanGatewaySign(
  method: string,
  partnerId: string,
  token: string,
  timestamp: string,
  partnerKey: string,
): string {
  return createHash("md5")
    .update(
      `${method}${partnerId}token${token}ts${timestamp}${partnerKey}`,
      "utf8",
    )
    .digest("hex")
    .toLowerCase();
}

export function jushuitanV2Sign(
  params: Record<string, string>,
  appSecret: string,
): string {
  const content = Object.entries(params)
    .filter(([key, value]) => key !== "sign" && value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}${value}`)
    .join("");
  return createHash("md5")
    .update(`${appSecret}${content}`, "utf8")
    .digest("hex")
    .toLowerCase();
}

export function mapJushuitanProduct(
  row: Record<string, unknown>,
): JushuitanProduct {
  const erpSkuId = String(row.sku_id ?? row.skuId ?? "").trim();
  const erpItemId = String(row.i_id ?? row.iId ?? erpSkuId).trim();
  if (!erpSkuId || !erpItemId)
    throw new JushuitanUnavailableException("聚水潭商品缺少款式编码或 SKU");
  const name = String(row.name ?? row.short_name ?? erpSkuId).trim();
  if (!name) throw new JushuitanUnavailableException("聚水潭商品缺少商品名称");
  const modifiedAt = optionalDate(row.modified);
  const weight = Number(row.weight ?? 0);
  const gallery = imageUrls(row);
  return {
    erpSkuId,
    erpItemId,
    name,
    shortName: optionalText(row.short_name),
    brand: optionalText(row.brand),
    specification: optionalText(row.properties_value ?? row.color),
    barcode: optionalText(row.sku_code ?? row.sku_codes),
    image: gallery[0] ?? null,
    gallery,
    tags: splitText(row.labels),
    salePriceCents: toCents(row.sale_price),
    marketPriceCents: optionalCents(row.market_price),
    costPriceCents: optionalCents(row.cost_price ?? row.purchase_price),
    weightGrams:
      Number.isFinite(weight) && weight > 0 ? Math.round(weight * 1_000) : null,
    enabled:
      Number(row.enabled ?? 1) === 1 && Number(row.stock_disabled ?? 0) !== 1,
    modifiedAt,
  };
}

function jushuitanRows(
  result: Record<string, unknown>,
): Record<string, unknown>[] {
  const candidates = [
    result.datas,
    result.inventorys,
    safeObject(result.data).datas,
    result.data,
  ];
  const selected = candidates.find(Array.isArray);
  return Array.isArray(selected) ? selected.map(safeObject) : [];
}

export async function lookupJushuitanAssignments(
  prisma: PrismaService,
  secrets: IntegrationSecretsService,
  skuIds: string[],
): Promise<JushuitanProduct[]> {
  if (
    !skuIds.length ||
    skuIds.length > 100 ||
    new Set(skuIds.map((id) => id.toLowerCase())).size !== skuIds.length
  )
    throw new BadRequestException("请选择1至100个不同的ERP规格");
  if (skuIds.some((id) => !id.trim() || /[,\r\n]/.test(id)))
    throw new BadRequestException("ERP SKU 编码格式不正确");
  const settings = await jushuitanSettings(prisma, secrets);
  const rows: Record<string, unknown>[] = [];
  const deadline = Date.now() + 40000;
  // /open/sku/query accepts at most 20 SKU codes per request.
  for (let offset = 0; offset < skuIds.length; offset += 20) {
    for (let page = 1; page <= 100; page++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0)
        throw new JushuitanUnavailableException("商品核对超时，本次未校正");
      const result = await callJushuitan(
        settings,
        settings.skuOperation,
        {
          sku_ids: skuIds.slice(offset, offset + 20).join(","),
          page_index: page,
          page_size: 100,
        },
        Math.min(20000, remaining),
      );
      const found = jushuitanRows(result);
      rows.push(...found);
      if (!hasNextPage(result) || !found.length) break;
      if (page === 100)
        throw new JushuitanUnavailableException("商品核对结果超过分页上限");
    }
  }
  return skuIds.map((id) => {
    const matches = rows.filter(
      (row) => normalizedSku(row) === id.toLowerCase(),
    );
    if (
      !matches.length ||
      matches.some((row) => !itemId(row)) ||
      new Set(matches.map(itemId)).size !== 1
    )
      throw new JushuitanUnavailableException(
        "聚水潭未完整返回规格的唯一款式编码，本次未校正",
      );
    return mapJushuitanProduct(matches[0]!);
  });
}

function exactSkuRow(
  rows: Record<string, unknown>[],
  requestedSku: string,
): Record<string, unknown> | undefined {
  return (
    rows.find(
      (row) => String(row.sku_id ?? row.skuId ?? "").trim() === requestedSku,
    ) ??
    rows.find(
      (row) =>
        String(row.sku_id ?? row.skuId ?? "")
          .trim()
          .toLowerCase() === requestedSku.toLowerCase(),
    )
  );
}

function itemId(row: Record<string, unknown>): string {
  return String(row.i_id ?? row.iId ?? "").trim();
}

function normalizedSku(row: Record<string, unknown>): string {
  return String(row.sku_id ?? row.skuId ?? "")
    .trim()
    .toLowerCase();
}

function sameSku(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function uniqueSkuRows(
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  const unique = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const sku = normalizedSku(row);
    if (sku) unique.set(sku, row);
  }
  return [...unique.values()];
}

function hasNextPage(result: Record<string, unknown>): boolean {
  return result.has_next === true || safeObject(result.data).has_next === true;
}

function inventoryStock(row: Record<string, unknown>): number {
  const raw = row.avl_qty ?? row.qty;
  const quantity = Number(raw);
  if (
    (typeof raw !== "number" && typeof raw !== "string") ||
    String(raw).trim() === "" ||
    !Number.isFinite(quantity) ||
    quantity > 2147483647
  ) {
    throw new JushuitanUnavailableException(
      "聚水潭库存响应缺少有效数量；本次未更新",
    );
  }
  return Math.max(0, Math.floor(quantity));
}

function selectedFields(
  value: Record<string, unknown>,
  names: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    names
      .filter((name) => value[name] !== undefined)
      .map((name) => [name, value[name]]),
  );
}

function imageUrls(row: Record<string, unknown>): string[] {
  const urls = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== "string") return;
    for (const candidate of value.split(/[\r\n,;]/)) {
      const url = candidate.trim();
      if (/^https?:\/\//i.test(url)) urls.add(url);
    }
  };
  add(row.pic_big);
  add(row.pic);
  if (Array.isArray(row.pics)) {
    for (const item of row.pics) {
      if (typeof item === "string") add(item);
      else {
        const image = safeObject(item);
        add(image.url ?? image.pic_big ?? image.pic);
      }
    }
  } else {
    add(row.pics);
  }
  return [...urls].slice(0, 20);
}

function splitText(value: unknown): string[] {
  return [
    ...new Set(
      String(value ?? "")
        .split(/[,，\r\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ].slice(0, 30);
}

function optionalText(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}

function optionalDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.valueOf()) ? null : date;
}

function toCents(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100)) : 0;
}

function optionalCents(value: unknown): number | null {
  return value === null || value === undefined || value === ""
    ? null
    : toCents(value);
}

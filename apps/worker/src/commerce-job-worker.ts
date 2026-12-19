import {
  CommerceJobStatus,
  CommerceOrderStatus,
  IntegrationState,
  PaymentStatus, PaymentChannel,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { createHash } from "node:crypto";
import { JushuitanTokenRenewal } from "./jushuitan-token-renewal";
import { GiftErpAfterSaleWorker } from "./gift-erp-aftersale-worker";
import { OrderErpScheduler } from "./order-erp-scheduler";
import { settleCommerceCommission } from "@saydian/commerce-domain";
import { commerceLogisticsTraces, erpOrderTransition, jushuitanWorkerEnabled, shouldPauseWorkers } from "@saydian/app-contracts";
import {
  markWorkerIntegrationVerified,
  resolveWorkerSecrets,
} from "./integration-secrets";

type JstSettings = {
  apiBase: string;
  appKey: string;
  appSecret: string;
  accessToken: string;
  shopId: string;
  paths: Record<string, string>;
};

export class CommerceJobWorker {
  private nextSettlementScan = 0;
  private settlementCursor: string | undefined;
  private readonly tokenRenewal: JushuitanTokenRenewal;
  private readonly giftErp: GiftErpAfterSaleWorker;
  private readonly orderScheduler: OrderErpScheduler;
  constructor(private readonly prisma: PrismaClient) { this.tokenRenewal = new JushuitanTokenRenewal(prisma); this.giftErp = new GiftErpAfterSaleWorker(prisma); this.orderScheduler = new OrderErpScheduler(prisma); }

  async runOnce(): Promise<boolean> {
    const generalEnabled = !shouldPauseWorkers(process.env);
    const jushuitanEnabled = jushuitanWorkerEnabled(process.env);
    if (!generalEnabled && !jushuitanEnabled) return false;
    if (jushuitanEnabled) {
      try { await this.orderScheduler.runOnce(); }
      catch { process.stderr.write('{"event":"jushuitan_order_schedule_failed"}\n'); }
      try { await this.tokenRenewal.runOnce(); }
      catch { process.stderr.write('{"event":"jushuitan_renewal_check_failed"}\n'); }
      try { await this.giftErp.runOnce(); }
      catch { process.stderr.write('{"event":"gift_erp_aftersale_check_failed"}\n'); }
    }
    if (generalEnabled) await this.scheduleSettlements();
    await this.recoverStaleClaims(generalEnabled ? undefined : true);
    const job = await this.prisma.commerceIntegrationJob.findFirst({
      where: {
        status: CommerceJobStatus.PENDING,
        nextRunAt: { lte: new Date() },
        ...(generalEnabled ? {} : { type: { startsWith: "JUSHUITAN_" } }),
      },
      orderBy: { createdAt: "asc" },
    });
    if (!job) return false;
    const claimed = await this.prisma.commerceIntegrationJob.updateMany({
      where: { id: job.id, status: CommerceJobStatus.PENDING },
      data: {
        status: CommerceJobStatus.RUNNING,
        attempt: { increment: 1 },
        lockedAt: new Date(),
      },
    });
    if (claimed.count !== 1) return true;
    try {
      await this.dispatch(job.type, asObject(job.payload));
      await this.prisma.commerceIntegrationJob.update({
        where: { id: job.id },
        data: {
          status: CommerceJobStatus.SUCCEEDED,
          finishedAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      });
    } catch (error) {
      const attempt = job.attempt + 1;
      const exhausted = attempt >= job.maxAttempts || error instanceof PermanentCommerceJobError;
      await this.prisma.commerceIntegrationJob.update({
        where: { id: job.id },
        data: {
          status: exhausted ? CommerceJobStatus.DEAD_LETTER : CommerceJobStatus.PENDING,
          nextRunAt: new Date(
            Date.now() + Math.min(2 ** Math.min(attempt, 10) * 15_000, 3_600_000),
          ),
          lockedAt: null,
          lastError: sanitizeError(error),
        },
      });
    }
    return true;
  }

  private async dispatch(type: string, payload: Record<string, unknown>) {
    const identifier = (key: string) => String(payload[key] ?? "").trim();
    if (type === "COMMISSION_SETTLEMENT") {
      const id = identifier("accrualId");
      const changed = await this.prisma.$transaction((tx) => settleCommerceCommission(tx, id));
      if (!changed) {
        const accrual = await this.prisma.commerceCommissionAccrual.findUnique({ where: { id } });
        if (accrual?.status === "FROZEN") throw new Error("Commission settlement waits for after-sale or migration review");
      }
      return;
    }
    if (type === "JUSHUITAN_ORDER_PUSH") {
      await this.uploadOrder(identifier("orderId"));
      return;
    }
    if (type === "JUSHUITAN_ORDER_LOG_SYNC") {
      await this.syncOrderLogs(identifier("orderId"));
      return;
    }
    if (type === "JUSHUITAN_ORDER_DETAIL_SYNC") {
      await this.syncOrderLogs(identifier("orderId"), true);
      return;
    }
    if (type === "JUSHUITAN_AFTER_SALE_PUSH") {
      await this.uploadAfterSale(identifier("afterSaleId"));
      return;
    }
    if (type === "JUSHUITAN_PRODUCT_SYNC") {
      await this.syncProducts(payload);
      return;
    }
    if (type === "JUSHUITAN_FULFILLMENT_SYNC") {
      await this.syncFulfillment();
      return;
    }
    throw new PermanentCommerceJobError(`Unsupported commerce job: ${type}`);
  }

  private async uploadOrder(orderId: string) {
    if (!orderId) throw new PermanentCommerceJobError("Order job has no orderId");
    const settings = await this.settings();
    if (!settings.shopId) throw new Error("Jushuitan shop id is unconfigured");
    const order = await this.prisma.commerceOrder.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        paymentIntents: { where: { status: PaymentStatus.SUCCEEDED } },
        partner: { select: { id: true, partnerNo: true, name: true } },
      },
    });
    if (!order) throw new PermanentCommerceJobError("Commerce order not found");
    if (order.executionOwner !== "NEW_SYSTEM") throw new Error("Order takeover has not been verified");
    if (![CommerceOrderStatus.PAID, CommerceOrderStatus.WAITING_FULFILLMENT].includes(order.status as "PAID" | "WAITING_FULFILLMENT")) {
      throw new PermanentCommerceJobError("Order is no longer awaiting ERP fulfillment");
    }
    if (!order.paymentIntents.length) throw new Error("Commerce order is not paid");
    if (order.paymentIntents.length !== 1) {
      throw new PermanentCommerceJobError("Commerce order has multiple successful payments and requires reconciliation before ERP upload");
    }
    const payment = order.paymentIntents[0]!;
    if (order.giftCardSerial ? payment.channel !== PaymentChannel.GIFT_REDEMPTION || payment.amountCents !== 0 || order.payableCents !== 0 : payment.channel === PaymentChannel.GIFT_REDEMPTION) {
      throw new PermanentCommerceJobError("Gift order settlement does not match its redemption evidence");
    }
    if (payment.amountCents !== order.payableCents) {
      throw new PermanentCommerceJobError("Commerce order payment amount does not match the payable amount");
    }
    if (order.partnerId && (!order.partner || order.partner.id !== order.partnerId)) {
      throw new PermanentCommerceJobError("Brand partner identity is missing or does not match the order");
    }
    const cleanIdentity = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
    let remark = order.adminRemark ?? undefined;
    if (order.giftCardSerial) {
      const identity = `礼品兑换：${cleanIdentity(order.giftCardSerial)}`;
      remark = [identity, order.adminRemark === identity ? "" : order.adminRemark].filter(Boolean).join("\n").slice(0,150);
    }
    if (order.partnerId) {
      // Keep the partner name and operational remarks; UUIDs/account numbers stay out of remarks.
      const identity = `品牌伙伴名称：${cleanIdentity(order.partner!.name)}`;
      const parts = [identity];
      if (order.adminRemark) parts.push(order.adminRemark);
      const complete = parts.join("\n");
      if (complete.length <= 150) remark = complete;
      else {
        let clipped = "";
        for (const character of complete) {
          if (clipped.length + character.length > 149) break;
          clipped += character;
        }
        remark = `${clipped}…`;
      }
    }
    const shopId = jstShopId(settings.shopId);
    const result = await this.call(settings, settings.paths.orderUpload!, [
      {
        shop_id: shopId,
        so_id: order.orderNo,
        order_date: formatJstDate(order.createdAt),
        shop_status: "WAIT_SELLER_SEND_GOODS",
        shop_buyer_id: order.partnerId ? `partner:${order.partnerId}` : order.userId,
        receiver_state: order.province,
        receiver_city: order.city,
        receiver_district: order.district,
        receiver_address: order.addressDetail,
        receiver_name: order.recipientName,
        receiver_phone: order.recipientMobile,
        receiver_mobile: order.recipientMobile,
        pay_amount: order.payableCents / 100,
        freight: order.shippingCents / 100,
        remark,
        buyer_message: order.buyerRemark ?? undefined,
        items: order.items.map((item) => ({
          outer_oi_id: item.id,
          sku_id: item.erpSkuIdSnapshot,
          shop_sku_id: item.skuId,
          name: item.nameSnapshot,
          properties_value: item.specificationSnapshot,
          qty: item.quantity,
          base_price: item.unitPriceCents / 100,
          amount: order.giftCardSerial ? 0 : item.totalCents / 100,
        })),
        pay: {
          outer_pay_id: payment.paymentNo,
          pay_date: formatJstDate(payment.paidAt ?? new Date()),
          payment: payment.channel === PaymentChannel.GIFT_REDEMPTION ? "礼品兑换" : payment.channel === PaymentChannel.PARTNER_BALANCE ? "品牌伙伴余额" : payment.channel,
          seller_account: payment.providerMerchantId ?? settings.shopId,
          buyer_account: order.partnerId ? `partner:${order.partnerId}` : order.userId,
          amount: payment.amountCents / 100,
        },
      },
    ]);
    const first = rows(result)[0];
    if (!first) throw new Error("Jushuitan order upload returned no per-order result");
    if (first.issuccess === false) {
      throw new Error(`Jushuitan order upload failed: ${String(first.msg ?? "unknown per-order error")}`);
    }
    await this.prisma.commerceOrder.update({
      where: { id: order.id },
      data: {
        erpOrderId: first?.o_id ? String(first.o_id) : order.erpOrderId,
        erpShopId: settings.shopId,
        erpStatus: "WAIT_SELLER_SEND_GOODS",
        status: order.status === CommerceOrderStatus.PAID
          ? CommerceOrderStatus.WAITING_FULFILLMENT
          : order.status,
      },
    });
  }

  private async uploadAfterSale(afterSaleId: string) {
    if (!afterSaleId) {
      throw new PermanentCommerceJobError("After-sale job has no afterSaleId");
    }
    const settings = await this.settings();
    if (!settings.shopId) throw new Error("Jushuitan shop id is unconfigured");
    const afterSale = await this.prisma.commerceAfterSale.findUnique({
      where: { id: afterSaleId },
      include: { order: { include: { items: true } }, items: { include: { orderItem: true } } },
    });
    if (!afterSale) throw new PermanentCommerceJobError("After-sale record not found");
    if (afterSale.executionOwner !== "NEW_SYSTEM" || afterSale.order.executionOwner !== "NEW_SYSTEM") throw new Error("After-sale takeover has not been verified");
    if (!["APPROVED", "WAITING_RETURN", "RETURNED"].includes(afterSale.status)) throw new PermanentCommerceJobError("After-sale is no longer approved for ERP submission");
    if (!afterSale.items.length) throw new PermanentCommerceJobError("After-sale lines require migration verification");
    const result = await this.call(settings, settings.paths.afterSaleUpload!, [
      {
        outer_as_id: afterSale.afterSaleNo,
        shop_id: Number(settings.shopId),
        so_id: afterSale.order.orderNo,
        shop_status: "wait",
        type: afterSale.type,
        remark: afterSale.reason,
        total_amount: afterSale.requestedCents / 100,
        refund: afterSale.requestedCents / 100,
        items: afterSale.items.map((item) => ({
          outer_oi_id: item.orderItemId,
          sku_id: item.orderItem.erpSkuIdSnapshot,
          qty: item.quantity,
          amount: item.amountCents / 100,
          type: afterSale.type === "EXCHANGE" ? "换货" : "退货",
        })),
      },
    ]);
    const first = rows(result)[0];
    await this.prisma.commerceAfterSale.update({
      where: { id: afterSale.id },
      data: {
        erpAfterSaleId: first?.as_id ? String(first.as_id) : afterSale.erpAfterSaleId,
        erpStatus: "wait",
      },
    });
  }

  private async syncProducts(payload: Record<string, unknown>) {
    const settings = await this.settings();
    const end = parseDate(payload.modifiedEnd) ?? new Date();
    const begin = parseDate(payload.modifiedBegin) ?? new Date(end.valueOf() - 24 * 3_600_000);
    if (begin >= end || end.valueOf() - begin.valueOf() > 31 * 86_400_000) {
      throw new PermanentCommerceJobError("Product sync window is invalid");
    }
    let page = 1;
    const skuIds: string[] = [];
    do {
      const result = await this.call(settings, settings.paths.sku!, {
        modified_begin: formatJstDate(begin),
        modified_end: formatJstDate(end),
        page_index: page,
        page_size: 100,
      });
      const items = rows(result);
      for (const item of items) {
        const mapped = mapJstProduct(item);
        const existing = await this.prisma.commerceProduct.findUnique({
          where: { erpItemId: mapped.erpItemId },
        });
        if (existing && existing.source !== "ERP") throw new PermanentCommerceJobError("ERP product code conflicts with a local product");
        const existingSku = await this.prisma.commerceSku.findUnique({ where: { erpSkuId: mapped.erpSkuId }, include: { product: true } });
        if (existingSku && existingSku.product.source !== "ERP") throw new PermanentCommerceJobError("ERP SKU code conflicts with a local SKU");
        const product = await this.prisma.commerceProduct.upsert({
          where: { erpItemId: mapped.erpItemId },
          create: {
            erpItemId: mapped.erpItemId,
            source: "ERP",
            name: mapped.name,
            coverImage: mapped.image,
            gallery: [],
            tags: [],
            erpModifiedAt: mapped.modifiedAt,
          },
          update: {
            name: mapped.name,
            coverImage: existing?.coverImage ?? mapped.image,
            erpModifiedAt: mapped.modifiedAt,
          },
        });
        await this.prisma.commerceSku.upsert({
          where: { erpSkuId: mapped.erpSkuId },
          create: {
            erpSkuId: mapped.erpSkuId,
            erpItemId: mapped.erpItemId,
            productId: product.id,
            specification: mapped.specification,
            image: mapped.image,
            salePriceCents: mapped.salePriceCents,
            marketPriceCents: mapped.marketPriceCents,
            costPriceCents: mapped.costPriceCents,
            enabled: mapped.enabled,
            weightGrams: mapped.weightGrams,
            erpModifiedAt: mapped.modifiedAt,
          },
          update: {
            productId: product.id,
            erpItemId: mapped.erpItemId,
            specification: mapped.specification,
            image: mapped.image,
            salePriceCents: mapped.salePriceCents,
            marketPriceCents: mapped.marketPriceCents,
            costPriceCents: mapped.costPriceCents,
            // ERP may close an existing SKU, but must never reopen a locally closed one.
            ...(mapped.enabled ? {} : { enabled: false }),
            weightGrams: mapped.weightGrams,
            erpModifiedAt: mapped.modifiedAt,
          },
        });
        skuIds.push(mapped.erpSkuId);
      }
      if (!hasNext(result) || items.length === 0) break;
      page += 1;
      if (page > 20_000) throw new Error("Jushuitan product pagination exceeded limit");
    } while (true);
    for (let offset = 0; offset < skuIds.length; offset += 100) {
      const result = await this.call(settings, settings.paths.inventory!, {
        sku_ids: skuIds.slice(offset, offset + 100).join(","),
        page_index: 1,
        page_size: 100,
      });
      for (const item of rows(result)) {
        const erpSkuId = String(item.sku_id ?? item.skuId ?? "").trim();
        if (!erpSkuId) continue;
        await this.prisma.commerceSku.updateMany({
          where: { erpSkuId, product: { source: "ERP" } },
          data: {
            stock: Math.max(0, Math.floor(Number(item.avl_qty ?? item.qty ?? item.stock ?? 0))),
          },
        });
      }
    }
  }

  private async syncFulfillment() {
    // Query the order as well as its carrier data: logistics alone cannot discover cancellations.
    const orders = await this.prisma.commerceOrder.findMany({
      where: { executionOwner: "NEW_SYSTEM", erpOrderId: { not: null },
        status: { in: ["PAID", "WAITING_FULFILLMENT", "SHIPPED", "AFTER_SALE", "CANCELLED"] } },
      orderBy: { erpProcessLogSyncedAt: { sort: "asc", nulls: "first" } }, take: 20,
    });
    for (const order of orders) await this.syncOrderLogs(order.id, true);
  }

  private async syncOrderLogs(orderId: string, syncStatus = false) {
    const order = await this.prisma.commerceOrder.findUnique({ where: { id: orderId } });
    if (!order || order.executionOwner !== "NEW_SYSTEM" || !order.erpOrderId || !/^[1-9]\d*$/.test(order.erpOrderId))
      throw new PermanentCommerceJobError("Order has no valid ERP order identifier");
    const erpId = Number(order.erpOrderId);
    if (!Number.isSafeInteger(erpId)) throw new PermanentCommerceJobError("ERP order identifier exceeds safe integer range");
    const settings = await this.settings(), events = new Map<string, { id: string; name: string; remark: string; time: string; operator: string }>();
    let erpStatus: string | undefined;
    let shipment: { trackingNo: string; logisticsCompany: string; logisticsCode: string | null; shippedAt: Date | null } | undefined;
    if (syncStatus) {
      const shopId = jstShopId(order.erpShopId ?? settings.shopId);
      const matches: Record<string, unknown>[] = [];
      for (let page = 1; page <= 20; page++) {
        const result = await this.call(settings, settings.paths.orderQuery!, {
          shop_id: shopId, so_ids: [order.orderNo], page_index: page, page_size: 50,
        });
        if (!Array.isArray(result.orders)) throw new Error("ERP order query response has no orders array");
        matches.push(...result.orders.map(asObject).filter(row =>
          String(row.o_id) === order.erpOrderId && String(row.so_id) === order.orderNo && String(row.shop_id) === String(shopId)));
        const next = [true, 1, "true", "1"].includes(result.has_next as any) || Number(result.page_count) > page;
        if (!next) break;
        if (page === 20) throw new Error("ERP order query pagination is incomplete");
      }
      if (matches.length !== 1) throw new Error("ERP order identity was not uniquely verified");
      const status = matches[0]!.status;
      if (typeof status !== "string" || !status.trim() || status.length > 80) throw new Error("ERP order status is missing or invalid");
      erpStatus = status.trim();
      const matched = matches[0]!;
      const trackingNo = typeof matched.l_id === "string" ? matched.l_id.trim() : "";
      if (erpStatus === "Sent" && trackingNo && trackingNo.length <= 200 && !/^0+$/.test(trackingNo)) {
        const sent = typeof matched.send_date === "string" ? matched.send_date.trim() : "";
        const timestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(sent) ? sent.replace(" ", "T") + "+08:00" : sent;
        shipment = { trackingNo, logisticsCompany: String(matched.logistics_company || matched.lc_name || "物流公司未返回").slice(0, 160),
          logisticsCode: matched.lc_id ? String(matched.lc_id).slice(0, 80) : null, shippedAt: parseDate(timestamp) };
      }
    }
    const shipments = new Map<string, NonNullable<typeof shipment>>();
    if (shipment) shipments.set(shipment.trackingNo, shipment);
    const carrierTraces = new Map<string, ReturnType<typeof commerceLogisticsTraces>>();
    let logisticsUnavailable = false;
    if (erpStatus === "Sent" && settings.paths.fulfillment) {
      try {
        for (let page = 1; page <= 20; page++) {
          const result = await this.call(settings, settings.paths.fulfillment, {
            shop_id: jstShopId(order.erpShopId ?? settings.shopId), so_ids: [order.orderNo], page_index: page, page_size: 50,
          });
          for (const row of rows(result)) {
            if (String(row.so_id ?? row.order_no ?? "") !== order.orderNo ||
              (row.o_id != null && String(row.o_id) !== order.erpOrderId) ||
              (row.shop_id != null && String(row.shop_id) !== String(jstShopId(order.erpShopId ?? settings.shopId)))) continue;
            const trackingNo = String(row.l_id ?? row.tracking_no ?? "").trim();
            if (!trackingNo || trackingNo.length > 200 || /^0+$/.test(trackingNo) || /[\x00-\x1f\x7f]/.test(trackingNo)) continue;
            const sent = typeof row.send_date === "string" ? row.send_date.trim() : "";
            const timestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(sent) ? sent.replace(" ", "T") + "+08:00" : sent;
            shipments.set(trackingNo, { trackingNo,
              logisticsCompany: String(row.logistics_company || row.lc_name || shipments.get(trackingNo)?.logisticsCompany || "物流公司未返回").slice(0, 160),
              logisticsCode: row.lc_id ? String(row.lc_id).slice(0, 80) : shipments.get(trackingNo)?.logisticsCode ?? null,
              shippedAt: parseDate(timestamp) ?? shipments.get(trackingNo)?.shippedAt ?? null,
            });
            const traces = commerceLogisticsTraces(row);
            if (traces.length) carrierTraces.set(trackingNo, traces);
          }
          const next = [true, 1, "true", "1"].includes(result.has_next as any) || Number(result.page_count) > page;
          if (!next) break;
          if (page === 20) logisticsUnavailable = true;
        }
      } catch { logisticsUnavailable = true; }
    }
    let truncated = false;
    for (let page = 1; page <= 20; page++) {
      const result = await this.call(settings, settings.paths.orderLogs!, { o_id: erpId, page_index: page, page_size: 300 });
      if (!Array.isArray(result.datas)) throw new Error("ERP operation log response has no datas array");
      for (const raw of result.datas) {
        const row = asObject(raw);
        // Provider output is untrusted. Never cache another order's operation records.
        if (String(row.o_id) !== order.erpOrderId) continue;
        const id = String(row.oa_id ?? "").slice(0, 80);
        if (!id) continue;
        events.set(id, { id, name: String(row.name ?? "").slice(0, 200), remark: String(row.remark ?? "").slice(0, 4000),
          time: String(row.created ?? "").slice(0, 80), operator: String(row.creator_name ?? "").slice(0, 120) });
      }
      const next = result.has_next === true || result.has_next === 1 || result.has_next === "true" || result.has_next === "1" || Number(result.page_count) > page;
      if (!next) break;
      if (page === 20) truncated = true;
    }
    const items = [...events.values()].sort((a,b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id, undefined, {numeric:true}));
    const where = {
      id: order.id, erpOrderId: order.erpOrderId, executionOwner: "NEW_SYSTEM",
      ...(syncStatus ? { version: order.version, erpStatus: order.erpStatus, updatedAt: order.updatedAt } : {}),
    };
    const data = { erpProcessLogJson: { items, truncated, logisticsUnavailable, ...(syncStatus ? { statusVerified: true } : {}) } as Prisma.InputJsonValue,
      erpProcessLogSyncedAt: new Date(), ...(erpStatus ? { erpStatus } : {}) };
    if (!syncStatus) { await this.prisma.commerceOrder.updateMany({ where, data }); return; }
    await this.prisma.$transaction(async tx => {
      const nextStatus = erpOrderTransition(order.status, erpStatus!, shipments.size > 0);
      const changed = await tx.commerceOrder.updateMany({ where, data: { ...data,
        ...(nextStatus ? { status: nextStatus, version: { increment: 1 },
          ...(nextStatus === "SHIPPED" ? { shippedAt: order.shippedAt ?? [...shipments.values()][0]!.shippedAt } : {}) } : {}),
      } });
      if (changed.count !== 1) throw new Error("Order changed during ERP query; retry required");
      for (const shipment of shipments.values()) {
        const traces = carrierTraces.get(shipment.trackingNo) || [];
        await tx.commerceShipment.upsert({ where: { orderId_trackingNo: { orderId: order.id, trackingNo: shipment.trackingNo } },
        create: { orderId: order.id, ...shipment, traceJson: traces.length ? traces : { source: "ERP_ORDER_QUERY", status: erpStatus! } },
        update: { logisticsCompany: shipment.logisticsCompany, logisticsCode: shipment.logisticsCode,
          ...(traces.length ? { traceJson: traces } : {}),
          ...(shipment.shippedAt ? { shippedAt: shipment.shippedAt } : {}) },
      });
      }
    });
  }

  private async settings(): Promise<JstSettings> {
    const integration = await this.prisma.integrationConfig.findUnique({
      where: { key: "jushuitan" },
    });
    if (!integration || integration.state !== IntegrationState.CONFIGURED) {
      throw new Error("Jushuitan integration is unconfigured");
    }
    const publicConfig = asObject(integration.publicConfig);
    const customPaths = asObject(publicConfig.paths);
    const customMethods = asObject(publicConfig.methods);
    const secrets = await resolveWorkerSecrets(this.prisma, "jushuitan", {
      appKey: "JUSHUITAN_APP_KEY",
      appSecret: "JUSHUITAN_APP_SECRET",
      accessToken: "JUSHUITAN_ACCESS_TOKEN",
      shopId: "JUSHUITAN_SHOP_ID",
    });
    const appKey = secrets.appKey ?? "";
    const appSecret = secrets.appSecret ?? "";
    const accessToken = secrets.accessToken ?? "";
    if (!appKey || !appSecret || !accessToken) {
      throw new Error("Jushuitan credentials are unconfigured");
    }
    return {
      apiBase: String(publicConfig.apiBase ?? "https://open.erp321.com/api/open/query.aspx").replace(/\/$/, ""),
      appKey,
      appSecret,
      accessToken,
      shopId: String(publicConfig.shopId ?? secrets.shopId ?? ""),
      paths: {
        sku: String(customMethods.sku ?? customPaths.sku ?? "sku.query"),
        inventory: String(customMethods.inventory ?? customPaths.inventory ?? "inventory.query"),
        orderUpload: String(customMethods.orderUpload ?? customPaths.orderUpload ?? "jushuitan.orders.upload"),
        afterSaleUpload: String(customMethods.afterSaleUpload ?? customPaths.afterSaleUpload ?? "aftersale.upload"),
        orderLogs: String(customMethods.orderLogs ?? customPaths.orderLogs ?? "order.action.query"),
        orderQuery: String(customMethods.orderQuery ?? customPaths.orderQuery ?? "orders.single.query"),
        fulfillment: String(customMethods.fulfillment ?? customPaths.fulfillment ?? "logistic.query"),
      },
    };
  }

  private async scheduleSettlements() {
    if (Date.now() < this.nextSettlementScan) return;
    this.nextSettlementScan = Date.now() + 60_000;
    const due = await this.prisma.commerceCommissionAccrual.findMany({ where: {
      status: "FROZEN", availableAt: { lte: new Date() }, settlementDaysSnapshot: { not: null },
      order: { executionOwner: "NEW_SYSTEM" },
    }, take: 100, orderBy: { id: "asc" },
      ...(this.settlementCursor ? { cursor: { id: this.settlementCursor }, skip: 1 } : {}),
    });
    for (const accrual of due) await this.prisma.commerceIntegrationJob.upsert({
      where: { idempotencyKey: `commission-settlement:${accrual.id}` },
      create: { type: "COMMISSION_SETTLEMENT", aggregateType: "commerce_commission", aggregateId: accrual.id,
        payload: { accrualId: accrual.id }, idempotencyKey: `commission-settlement:${accrual.id}` }, update: {},
    });
    this.settlementCursor = due.length === 100 ? due[due.length - 1]!.id : undefined;
  }

  private async call(
    settings: JstSettings,
    operation: string,
    body: unknown,
  ): Promise<Record<string, unknown>> {
    if (!operation.startsWith("/")) {
      const ts = String(Math.floor(Date.now() / 1_000));
      const url = new URL(settings.apiBase);
      url.searchParams.append("method", operation);
      url.searchParams.append("partnerid", settings.appKey);
      url.searchParams.append("token", settings.accessToken);
      url.searchParams.append("ts", ts);
      url.searchParams.append(
        "sign",
        jstGatewaySign(operation, settings.appKey, settings.accessToken, ts, settings.appSecret),
      );
      return this.parseResponse(
        await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body ?? {}),
          signal: AbortSignal.timeout(20_000),
        }),
      );
    }
    const params: Record<string, string> = {
      access_token: settings.accessToken,
      app_key: settings.appKey,
      timestamp: String(Math.floor(Date.now() / 1_000)),
      version: "2",
      charset: "utf-8",
      biz: JSON.stringify(body ?? {}),
    };
    params.sign = jstSign(params, settings.appSecret);
    return this.parseResponse(await fetch(`${settings.apiBase}${operation}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(20_000),
    }));
  }

  private async parseResponse(response: Response): Promise<Record<string, unknown>> {
    const text = await response.text();
    let result: Record<string, unknown>;
    try {
      result = asObject(JSON.parse(text));
    } catch {
      throw new Error(`Jushuitan returned non-JSON HTTP ${response.status}`);
    }
    if (
      !response.ok ||
      result.issuccess === false ||
      (result.code !== undefined && Number(result.code) !== 0)
    ) {
      const code = Number(result.code);
      const message = String(result.msg ?? result.message ?? response.status);
      if (code === 190) {
        throw new PermanentCommerceJobError("聚水潭未授权当前接口（错误码 190），请为该应用申请对应接口权限");
      }
      throw new Error(`Jushuitan request failed: ${message}`);
    }
    await markWorkerIntegrationVerified(this.prisma, "jushuitan");
    return { ...asObject(result.data), ...result };
  }

  private async recoverStaleClaims(jushuitanOnly = false) {
    await this.prisma.commerceIntegrationJob.updateMany({
      where: {
        status: CommerceJobStatus.RUNNING,
        lockedAt: { lt: new Date(Date.now() - 5 * 60_000) },
        ...(jushuitanOnly ? { type: { startsWith: "JUSHUITAN_" } } : {}),
      },
      data: { status: CommerceJobStatus.PENDING, lockedAt: null },
    });
  }
}

export class PermanentCommerceJobError extends Error {}

export function jstGatewaySign(
  method: string,
  partnerId: string,
  token: string,
  timestamp: string,
  partnerKey: string,
): string {
  return createHash("md5")
    .update(`${method}${partnerId}token${token}ts${timestamp}${partnerKey}`, "utf8")
    .digest("hex")
    .toLowerCase();
}

export function jstSign(params: Record<string, string>, appSecret: string): string {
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

export function mapJstProduct(row: Record<string, unknown>) {
  const erpSkuId = String(row.sku_id ?? row.skuId ?? "").trim();
  const erpItemId = String(row.i_id ?? row.iId ?? erpSkuId).trim();
  if (!erpSkuId || !erpItemId) throw new Error("Jushuitan product identifiers are missing");
  const modified = row.modified ? new Date(String(row.modified)) : null;
  const weight = Number(row.weight ?? 0);
  return {
    erpSkuId,
    erpItemId,
    name: String(row.name ?? row.short_name ?? erpSkuId),
    specification: row.properties_value ? String(row.properties_value) : null,
    image: row.pic_big ? String(row.pic_big) : row.pic ? String(row.pic) : null,
    salePriceCents: toCents(row.sale_price),
    marketPriceCents: optionalCents(row.market_price),
    costPriceCents: optionalCents(row.cost_price),
    enabled: Number(row.enabled ?? 1) === 1 && Number(row.stock_disabled ?? 0) !== 1,
    weightGrams: Number.isFinite(weight) && weight > 0 ? Math.round(weight * 1_000) : null,
    modifiedAt: modified && !Number.isNaN(modified.valueOf()) ? modified : null,
  };
}

function rows(result: Record<string, unknown>): Record<string, unknown>[] {
  const candidates = [result.datas, result.orders, result.inventorys, result.data];
  const selected = candidates.find(Array.isArray);
  return Array.isArray(selected) ? selected.map(asObject) : [];
}

function hasNext(result: Record<string, unknown>): boolean {
  return result.has_next === true || asObject(result.data).has_next === true;
}

function toCents(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100)) : 0;
}

function optionalCents(value: unknown): number | null {
  return value === null || value === undefined || value === "" ? null : toCents(value);
}

function jstShopId(value: string): number {
  if (!/^\d+$/.test(value)) throw new PermanentCommerceJobError("Jushuitan shop id must be a positive integer");
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw new PermanentCommerceJobError("Jushuitan shop id must be a positive integer");
  return number;
}

function formatJstDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const shanghai = new Date(date.valueOf() + 8 * 60 * 60 * 1_000);
  return `${shanghai.getUTCFullYear()}-${pad(shanghai.getUTCMonth() + 1)}-${pad(shanghai.getUTCDate())} ${pad(shanghai.getUTCHours())}:${pad(shanghai.getUTCMinutes())}:${pad(shanghai.getUTCSeconds())}`;
}

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.valueOf()) ? null : date;
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function sanitizeError(error: unknown): string {
  return (error instanceof Error ? error.message : "commerce job failed")
    .replace(/[\r\n]/g, " ")
    .slice(0, 1_000);
}

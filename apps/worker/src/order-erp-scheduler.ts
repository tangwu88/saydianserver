import type { PrismaClient } from "@prisma/client";

/** Queue provider reads independently of visits to the order page. */
export class OrderErpScheduler {
  private nextScan = 0;
  constructor(private readonly prisma: PrismaClient) {}

  async runOnce(now = Date.now()): Promise<void> {
    if (now < this.nextScan) return;
    this.nextScan = now + 15_000;
    const integration = await this.prisma.integrationConfig.findUnique({
      where: { key: "jushuitan" }, select: { state: true },
    });
    if (integration?.state !== "CONFIGURED") return;
    // Respect in-flight work and its existing retry/backoff. Bound the automatic backlog.
    const blocked = await this.prisma.commerceIntegrationJob.findMany({
      where: { type: { in: ["JUSHUITAN_ORDER_DETAIL_SYNC", "JUSHUITAN_ORDER_LOG_SYNC"] },
        aggregateType: "commerce_order", OR: [
          { status: { in: ["PENDING", "RUNNING"] } },
          { status: "DEAD_LETTER", createdAt: { gte: new Date(now - 300_000) } },
        ] },
      select: { aggregateId: true }, take: 100,
    });
    if (blocked.length >= 100) return;
    const excluded = blocked.map(job => job.aggregateId).filter((id): id is string => !!id);
    let queued = 0;
    for (const [statuses, age] of [
      [["PAID", "WAITING_FULFILLMENT"], 60_000],
      [["SHIPPED", "AFTER_SALE"], 300_000],
    ] as const) {
      const remaining = Math.min(20, 100 - blocked.length) - queued;
      if (remaining <= 0) break;
      const orders = await this.prisma.commerceOrder.findMany({
        where: { executionOwner: "NEW_SYSTEM", erpOrderId: { not: null },
          id: { notIn: [...excluded] }, status: { in: [...statuses] },
          OR: [{ erpProcessLogSyncedAt: null }, { erpProcessLogSyncedAt: { lte: new Date(now - age) } }] },
        select: { id: true, erpOrderId: true },
        orderBy: [{ erpProcessLogSyncedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }], take: remaining,
      });
      for (const order of orders) {
        if (!/^[1-9]\d*$/.test(order.erpOrderId || "")) continue;
        const key = `erp-order-detail:${order.id}:${Math.floor(now / 60_000)}`;
        await this.prisma.commerceIntegrationJob.upsert({ where: { idempotencyKey: key },
          create: { type: "JUSHUITAN_ORDER_DETAIL_SYNC", aggregateType: "commerce_order",
            aggregateId: order.id, payload: { orderId: order.id }, idempotencyKey: key }, update: {} });
        excluded.push(order.id);
        queued++;
      }
    }
  }
}

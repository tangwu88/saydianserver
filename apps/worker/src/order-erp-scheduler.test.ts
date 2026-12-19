import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderErpScheduler } from "./order-erp-scheduler";
import { CommerceJobWorker } from "./commerce-job-worker";

function fixture() {
  const db = {
    integrationConfig: { findUnique: vi.fn().mockResolvedValue({ state: "CONFIGURED" }) },
    commerceIntegrationJob: { findMany: vi.fn().mockResolvedValue([]), upsert: vi.fn() },
    commerceOrder: { findMany: vi.fn().mockResolvedValue([]) },
  };
  return { db, scheduler: new OrderErpScheduler(db as any) };
}
afterEach(() => vi.unstubAllEnvs());
describe("automatic ERP order scheduling", () => {
  it("queues stale waiting orders independently of page views, reusing HTTP deduplication keys", async () => {
    const { db, scheduler } = fixture();
    db.commerceOrder.findMany.mockResolvedValueOnce([{ id: "order", erpOrderId: "813819" }]);
    await scheduler.runOnce(600_000);
    expect(db.commerceIntegrationJob.upsert).toHaveBeenCalledWith({ where: { idempotencyKey: "erp-order-detail:order:10" },
      create: { type: "JUSHUITAN_ORDER_DETAIL_SYNC", aggregateType: "commerce_order", aggregateId: "order", payload: { orderId: "order" }, idempotencyKey: "erp-order-detail:order:10" }, update: {} });
    expect(db.commerceOrder.findMany.mock.calls[0]![0]).toMatchObject({ where: { executionOwner: "NEW_SYSTEM", status: { in: ["PAID", "WAITING_FULFILLMENT"] }, OR: [{ erpProcessLogSyncedAt: null }, { erpProcessLogSyncedAt: { lte: new Date(540_000) } }] }, take: 20 });
    await scheduler.runOnce(601_000);
    expect(db.integrationConfig.findUnique).toHaveBeenCalledTimes(1);
  });
  it("excludes jobs under retry or processing, prioritizes waiting orders, and respects the backlog cap", async () => {
    const { db, scheduler } = fixture();
    db.commerceIntegrationJob.findMany.mockResolvedValue([{ aggregateId: "retry" }]);
    db.commerceOrder.findMany.mockResolvedValueOnce([{ id: "waiting", erpOrderId: "1" }]).mockResolvedValueOnce([{ id: "sent", erpOrderId: "2" }]);
    await scheduler.runOnce(600_000);
    expect(db.commerceOrder.findMany.mock.calls[1]![0]).toMatchObject({ where: { id: { notIn: ["retry", "waiting"] }, status: { in: ["SHIPPED", "AFTER_SALE"] } }, take: 19 });
    expect(db.commerceIntegrationJob.upsert).toHaveBeenCalledTimes(2);
    db.commerceIntegrationJob.findMany.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ aggregateId: String(i) })));
    db.commerceOrder.findMany.mockClear(); await scheduler.runOnce(620_000);
    expect(db.commerceOrder.findMany).not.toHaveBeenCalled();
  });
  it("does not query orders for an unconfigured integration or queue malformed ERP ids", async () => {
    const { db, scheduler } = fixture();
    db.integrationConfig.findUnique.mockResolvedValueOnce({ state: "UNCONFIGURED" });
    await scheduler.runOnce(600_000); expect(db.commerceOrder.findMany).not.toHaveBeenCalled();
    db.commerceOrder.findMany.mockResolvedValueOnce([{ id: "bad", erpOrderId: "0" }]);
    await scheduler.runOnce(620_000); expect(db.commerceIntegrationJob.upsert).not.toHaveBeenCalled();
  });
  it.each(["MAINTENANCE_READ_ONLY", "BUSINESS_WRITES_PAUSED"])("does not schedule during %s", async flag => {
    vi.stubEnv(flag, "true");
    const { db } = fixture();
    await new CommerceJobWorker(db as any).runOnce();
    expect(db.integrationConfig.findUnique).not.toHaveBeenCalled();
  });
});

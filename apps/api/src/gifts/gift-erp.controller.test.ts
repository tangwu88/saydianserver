import "reflect-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRole } from "@prisma/client";
import { giftErpConfigKey } from "@saydian/app-contracts";
import { GiftErpController } from "./gift-erp.controller";
import { AdminAuthGuard } from "../admin/admin-auth";
afterEach(() => vi.unstubAllEnvs());
function fixture() {
  let row: any = null;
  const audits: any[] = [];
  const db: any = {
    appSetting: {
      findUnique: vi.fn(async ({ where }: any) =>
        where.key === giftErpConfigKey ? row : null,
      ),
      count: vi.fn(async () => 0),
      upsert: vi.fn(async ({ create, update }: any) => {
        row = {
          ...(row ?? create),
          ...(row ? update : {}),
          updatedAt: new Date(),
        };
      }),
    },
    integrationConfig: {
      findUnique: vi.fn(async () => ({ state: "CONFIGURED" })),
    },
    auditLog: { create: vi.fn(async ({ data }: any) => audits.push(data)) },
    $queryRaw: vi.fn(),
    $transaction: async (fn: any) => fn(db),
  };
  return {
    controller: new GiftErpController(db),
    db,
    audits,
    cursor: () => {
      db.appSetting.findUnique.mockImplementation(async ({ where }: any) =>
        where.key === giftErpConfigKey ? row : { key: where.key, value: {} },
      );
    },
  };
}
describe("gift ERP admin boundary", () => {
  it("filters related logs and totals before pagination and excludes unlinked pending reviews", async () => {
    const h = fixture();
    h.db.auditLog.findMany = vi.fn(async () => []);
    h.db.auditLog.count = vi.fn(async () => 0);
    await h.controller.logs({ page: "2" });
    await h.controller.status();
    const query = h.db.auditLog.findMany.mock.calls[0][0];
    expect(query).toMatchObject({
      skip: 20,
      take: 20,
      where: {
        OR: [
          {
            action: {
              in: [
                "GIFT_ERP_CONFIG",
                "GIFT_ERP_HOLD",
                "GIFT_ERP_RELEASE",
                "GIFT_ERP_VOID",
              ],
            },
          },
          {
            action: "GIFT_ERP_REVIEW",
            afterJson: { path: ["giftRelated"], equals: true },
          },
        ],
      },
    });
    expect(h.db.auditLog.count).toHaveBeenCalledWith({ where: query.where });
    expect(h.db.appSetting.count).toHaveBeenCalledWith({
      where: {
        key: { startsWith: "commerce_gift_erp_review_" },
        value: { path: ["giftRelated"], equals: true },
      },
    });
  });
  it("can expand a running selected scope to all shops but cannot shrink all-shop scope", async () => {
    const h = fixture(),
      base = {
        enabled: true,
        shopIds: [3],
        startAt: "2026-01-01T00:00:00.000Z",
        expectedUpdatedAt: null,
      };
    const first = await h.controller.configure({ id: "admin" }, base);
    h.cursor();
    const all = await h.controller.configure(
      { id: "admin" },
      {
        ...base,
        allShops: true,
        shopIds: [],
        expectedUpdatedAt: first.updatedAt,
      },
    );
    expect(all.config).toMatchObject({ allShops: true, shopIds: [] });
    await expect(
      h.controller.configure(
        { id: "admin" },
        { ...base, expectedUpdatedAt: all.updatedAt },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.controller.configure(
        { id: "admin" },
        {
          ...base,
          allShops: true,
          shopIds: [],
          startAt: "2026-01-02T00:00:00.000Z",
          expectedUpdatedAt: all.updatedAt,
        },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("presents both historical manual voids and automatic receipt voids as read-only records", async () => {
    const h = fixture(),
      adminId = "00000000-0000-4000-8000-000000000001",
      stamp = new Date("2026-12-01T01:00:00Z");
    const records = [
      {
        id: "manual",
        action: "GIFT_CARD_VOID",
        entityId: "card-a",
        actorType: "ADMIN",
        actorId: adminId,
        createdAt: stamp,
        beforeJson: { status: "ACTIVE", cardNo: "80100611" },
        afterJson: {
          cardNo: "80100611",
          status: "VOID",
          reason: "补发新卡，旧卡作废",
        },
      },
      {
        id: "erp",
        action: "GIFT_ERP_VOID",
        entityId: "card-b",
        actorType: "SYSTEM",
        actorId: "gift-erp-aftersale",
        createdAt: stamp,
        beforeJson: { status: "FROZEN" },
        afterJson: {
          cardNo: "80100612",
          status: "VOID",
          orderNo: "SYNTHETIC-ORDER",
          orderId: "123",
          asId: "456",
          goodStatus: "SELLER_RECEIVED",
        },
      },
    ];
    h.db.auditLog.findMany = vi.fn(async () => records);
    h.db.auditLog.count = vi.fn(async () => 2);
    h.db.adminUser = {
      findMany: vi.fn(async () => [
        { id: adminId, username: "admin", displayName: "合成管理员" },
      ]),
    };
    const result = await h.controller.voidRecords({ q: "801006", page: "2" });
    expect(result.items[0]).toMatchObject({
      source: "MANUAL",
      cardNo: "80100611",
      reason: "补发新卡，旧卡作废",
      operatorName: "合成管理员",
      beforeStatus: "ACTIVE",
      voidedAt: stamp,
    });
    expect(result.items[1]).toMatchObject({
      source: "ERP",
      cardNo: "80100612",
      afterSaleId: "456",
      receiptStatus: "SELLER_RECEIVED",
      operatorName: "系统自动",
      reason: "聚水潭售后确认收货，自动作废兑换卡",
    });
    expect(h.db.auditLog.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        action: { in: ["GIFT_CARD_VOID", "GIFT_ERP_VOID"] },
        OR: expect.any(Array),
      },
      skip: 20,
      take: 20,
    });
    expect(h.db.adminUser.findMany.mock.calls[0][0].select).toEqual({
      id: true,
      username: true,
      displayName: true,
    });
    expect(h.db.auditLog.create).not.toHaveBeenCalled();
    expect(h.db.appSetting.upsert).not.toHaveBeenCalled();
  });
  it("filters void source and rejects unknown sources or excessive queries", async () => {
    const h = fixture();
    h.db.auditLog.findMany = vi.fn(async () => []);
    h.db.auditLog.count = vi.fn(async () => 0);
    await h.controller.voidRecords({ source: "ERP", page: "-1" });
    expect(h.db.auditLog.findMany.mock.calls[0][0]).toMatchObject({
      where: { action: { in: ["GIFT_ERP_VOID"] } },
      skip: 0,
    });
    await expect(
      h.controller.voidRecords({ source: "DELETE" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.controller.voidRecords({ q: "x".repeat(81) }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("requires authenticated super admin on the whole controller", () => {
    expect(Reflect.getMetadata("__guards__", GiftErpController)).toContain(
      AdminAuthGuard,
    );
    expect(
      Reflect.getMetadata("saydian.admin-roles", GiftErpController),
    ).toEqual([AdminRole.SUPER_ADMIN]);
  });
  it("defaults off without a write on a GET", async () => {
    const h = fixture();
    expect(await h.controller.status()).toMatchObject({
      config: { enabled: false, shopIds: [] },
      updatedAt: null,
    });
    expect(h.db.appSetting.upsert).not.toHaveBeenCalled();
  });
  it("saves private settings with an optimistic timestamp and audit", async () => {
    const h = fixture();
    const body = {
      enabled: true,
      shopIds: [3],
      startAt: "2026-12-01T00:00:00Z",
      expectedUpdatedAt: null,
    };
    const result = await h.controller.configure({ id: "admin" }, body);
    expect(result.config).toMatchObject({ enabled: true, shopIds: [3] });
    expect(h.audits).toHaveLength(1);
    await expect(
      h.controller.configure({ id: "admin" }, body),
    ).rejects.toMatchObject({ status: 409 });
    expect(h.db.appSetting.upsert.mock.calls[0][0].create.public).toBe(false);
  });
  it("rejects US and unknown fields before any configuration mutation", async () => {
    const h = fixture();
    const body = {
      enabled: true,
      shopIds: [3],
      startAt: "2026-12-01T00:00:00Z",
      expectedUpdatedAt: null,
    };
    await expect(
      h.controller.configure({ id: "admin" }, { ...body, secret: "ignored" }),
    ).rejects.toMatchObject({ status: 400 });
    vi.stubEnv("DEPLOYMENT_SITE", "us");
    await expect(
      h.controller.configure({ id: "admin" }, body),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.db.appSetting.upsert).not.toHaveBeenCalled();
  });
});

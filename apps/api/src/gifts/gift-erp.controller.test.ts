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
  return { controller: new GiftErpController(db), db, audits };
}
describe("gift ERP admin boundary", () => {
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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GiftErpAfterSaleWorker,
  matchGiftErpCards,
} from "./gift-erp-aftersale-worker";
import { giftErpConfigKey, giftErpCursorKey } from "@saydian/app-contracts";
const sale = {
  as_id: 1,
  o_id: 2,
  shop_id: 3,
  items: [{ sku_id: "SKU", qty: 1, outer_oi_id: "line" }],
};
function fixture(patch: Record<string, unknown> = {}) {
  const ship = {
    shop_id: 3,
    o_id: 2,
    io_id: 4,
    order_type: "普通订单",
    status: "Confirmed",
    items: [{ sku_id: "SKU", qty: 1, outer_oi_id: "line" }],
    sns: [{ sku_id: "SKU", sn: "SERIAL" }],
    ...patch,
  };
  const hit = {
    sku_sn: "SERIAL",
    sku_id: "SKU",
    shop_id: 3,
    o_id: 2,
    io_id: 4,
    type: "SerialNumber",
    status: "Out",
    remark: "80100611",
  };
  const call = vi.fn(async (path, biz) =>
    path.includes("skusn")
      ? [hit]
      : { datas: biz.archive ? [] : [ship], has_next: false },
  );
  return { ship, hit, call };
}
afterEach(() => vi.unstubAllEnvs());
describe("ERP serial and original shipment match", () => {
  it("retains a proven card link when a different returned serial has a non-card remark", async () => {
    const h = fixture(),
      found: string[] = [];
    h.ship.items[0]!.qty = 2;
    h.ship.sns.push({ sku_id: "SKU", sn: "OTHER" });
    const mixed = { ...sale, items: [{ ...sale.items[0]!, qty: 2 }] };
    await expect(
      matchGiftErpCards(
        mixed,
        async (path, biz) =>
          path.includes("skusn")
            ? [
                {
                  ...h.hit,
                  sku_sn: biz.sku_sns[0],
                  remark:
                    biz.sku_sns[0] === "OTHER"
                      ? "MAC:00:11:22:33:44:55"
                      : "80100611",
                },
              ]
            : h.call(path, biz),
        (n) => found.push(n),
      ),
    ).rejects.toThrow("唯一码备注不是完整兑换卡号");
    expect(found).toEqual(["80100611"]);
  });
  it("reads only a verified serial's remark", async () => {
    const h = fixture();
    expect(await matchGiftErpCards(sale, h.call)).toEqual(["80100611"]);
    expect(h.call.mock.calls.at(-1)?.[1]).toMatchObject({
      sku_sns: ["SERIAL"],
    });
  });
  it("supports the website tenant's nested tracking data array", async () => {
    const h = fixture();
    expect(
      await matchGiftErpCards(sale, async (path, biz) =>
        path.includes("skusn") ? { data: [h.hit] } : h.call(path, biz),
      ),
    ).toEqual(["80100611"]);
  });
  it("proves a returned serial against the original outbound plus exact after-sale serial when its current IO changed", async () => {
    const h = fixture();
    h.hit.io_id = 5;
    h.hit.status = "Pack";
    const returned = {
      ...sale,
      type: "普通退货",
      status: "Confirmed",
      shop_status: "WAIT_SELLER_CONFIRM_GOODS",
      good_status: "SELLER_RECEIVED",
      sns: [{ sku_id: "SKU", sn: "SERIAL" }],
    };
    expect(
      await matchGiftErpCards(returned, async (path, biz) =>
        path.includes("skusn") ? { data: [h.hit] } : h.call(path, biz),
      ),
    ).toEqual(["80100611"]);
    await expect(
      matchGiftErpCards({ ...returned, sns: [] }, h.call),
    ).rejects.toThrow(/关系/);
    await expect(
      matchGiftErpCards(
        {
          ...returned,
          shop_status: "WAIT_SELLER_AGREE",
          good_status: "BUYER_RECEIVED",
        },
        h.call,
      ),
    ).rejects.toThrow(/关系/);
    h.hit.o_id = 99;
    await expect(matchGiftErpCards(returned, h.call)).rejects.toThrow(/关系/);
  });
  it.each(["o_id", "shop_id", "io_id", "sku_id", "type"])(
    "rejects mismatched %s",
    async (field) => {
      const h = fixture();
      (h.hit as any)[field] = "OTHER";
      await expect(matchGiftErpCards(sale, h.call)).rejects.toThrow(/关系/);
    },
  );
  it("rejects a MAC remark and arbitrary text", async () => {
    const h = fixture();
    h.hit.remark = "80:10:06:11:22:33";
    await expect(matchGiftErpCards(sale, h.call)).rejects.toThrow(/备注/);
  });
  it("does not infer a partial quantity return from the whole order", async () => {
    const h = fixture({
      items: [{ sku_id: "SKU", qty: 2, outer_oi_id: "line" }],
      sns: [
        { sku_id: "SKU", sn: "SERIAL" },
        { sku_id: "SKU", sn: "OTHER" },
      ],
    });
    await expect(matchGiftErpCards(sale, h.call)).rejects.toThrow(/唯一码/);
    expect(
      await matchGiftErpCards(
        { ...sale, sns: [{ sku_id: "SKU", sn: "SERIAL" }] },
        h.call,
      ),
    ).toEqual(["80100611"]);
  });
  it("rejects missing pagination and duplicate serial records", async () => {
    await expect(
      matchGiftErpCards(sale, async () => ({ datas: [] })),
    ).rejects.toThrow(/分页/);
    const h = fixture();
    await expect(
      matchGiftErpCards(sale, async (path, biz) =>
        path.includes("skusn") ? [h.hit, h.hit] : h.call(path, biz),
      ),
    ).rejects.toThrow(/不唯一/);
  });
  it.each([
    "MAINTENANCE_READ_ONLY",
    "BUSINESS_WRITES_PAUSED",
    "WORKER_OUTBOUND_PAUSED",
  ])("does no reads or writes during %s", async (flag) => {
    vi.stubEnv(flag, "true");
    vi.stubEnv("JUSHUITAN_OUTBOUND_ENABLED", "false");
    const findUnique = vi.fn();
    await new GiftErpAfterSaleWorker({
      appSetting: { findUnique },
    } as any).runOnce();
    expect(findUnique).not.toHaveBeenCalled();
  });
});

function integrationFixture() {
  vi.stubEnv("JUSHUITAN_APP_KEY", "synthetic-key");
  vi.stubEnv("JUSHUITAN_APP_SECRET", "synthetic-secret");
  vi.stubEnv("JUSHUITAN_ACCESS_TOKEN", "synthetic-token");
  vi.stubEnv("DEPLOYMENT_SITE", "cn");
  vi.stubEnv("WORKER_OUTBOUND_PAUSED", "false");
  vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
  vi.stubEnv("MAINTENANCE_READ_ONLY", "false");
  let settings = new Map<string, any>([
    [
      giftErpConfigKey,
      {
        key: giftErpConfigKey,
        public: false,
        value: {
          enabled: true,
          shopIds: [3],
          startAt: new Date(Date.now() - 3600_000).toISOString(),
        },
        updatedAt: new Date(),
      },
    ],
  ]);
  let card: any = {
    id: "00000000-0000-4000-8000-000000000001",
    cardNo: "80100611",
    status: "ACTIVE",
    version: 0,
  };
  let audits: any[] = [];
  const db: any = {
    appSetting: {
      findUnique: vi.fn(async ({ where }: any) =>
        structuredClone(settings.get(where.key) ?? null),
      ),
      findMany: vi.fn(async ({ where, take }: any) =>
        [...settings.values()]
          .filter((x) => x.key.startsWith(where.key.startsWith))
          .slice(0, take),
      ),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const row = {
          ...(settings.get(where.key) ?? create),
          ...(settings.has(where.key) ? update : {}),
          updatedAt: new Date(),
        };
        settings.set(where.key, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = {
          ...settings.get(where.key),
          ...data,
          updatedAt: new Date(),
        };
        settings.set(where.key, row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        settings.delete(where.key);
        return { count: 1 };
      }),
    },
    integrationConfig: {
      findUnique: vi.fn(async () => ({ state: "CONFIGURED" })),
    },
    integrationSecret: { findUnique: vi.fn(async () => null) },
    commerceGiftCard: {
      findMany: vi.fn(async ({ where }: any) =>
        where.cardNo.in.includes(card.cardNo) ? [{ cardNo: card.cardNo }] : [],
      ),
      findUnique: vi.fn(async ({ where }: any) =>
        where.cardNo === card.cardNo ? { ...card } : null,
      ),
      update: vi.fn(async ({ data }: any) => {
        card = { ...card, status: data.status, version: card.version + 1 };
        return card;
      }),
    },
    auditLog: {
      create: vi.fn(async ({ data }: any) => {
        audits.push(data);
        return data;
      }),
    },
    $queryRaw: vi.fn(async () => []),
    $transaction: async (fn: any) => {
      const before = structuredClone(settings),
        previousCard = { ...card },
        beforeAudits = [...audits];
      try {
        return await fn(db);
      } catch (e) {
        settings = before;
        card = previousCard;
        audits = beforeAudits;
        throw e;
      }
    },
  };
  const data: any = {
    ...sale,
    type: "普通退货",
    status: "WaitConfirm",
    shop_status: "WAIT_SELLER_AGREE",
    good_status: "BUYER_RECEIVED",
    modified: new Date().toISOString(),
    ts: "1",
    so_id: "SYNTHETIC-ORDER",
  };
  const h = fixture();
  let afterRequest = () => {};
  const request = vi.fn(async (url: any, options: any) => {
    expect(new URL(url).hostname).toBe("openapi.jushuitan.com");
    expect(options.redirect).toBe("error");
    const params = new URLSearchParams(options.body),
      biz = JSON.parse(params.get("biz")!);
    expect(params.get("sign")).toMatch(/^[a-f0-9]{32}$/);
    const result = String(url).includes("refund/single/query")
      ? { datas: [data], has_next: false }
      : await h.call(String(url), biz);
    afterRequest();
    return new Response(JSON.stringify({ code: 0, data: result }));
  });
  return {
    db,
    data,
    hit: h.hit,
    ship: h.ship,
    request,
    reply: (value: any) =>
      request.mockImplementationOnce(
        async () => new Response(JSON.stringify({ code: 0, data: value })),
      ),
    run: () => new GiftErpAfterSaleWorker(db, request as any).runOnce(),
    card: () => card,
    settings: () => settings,
    audits: () => audits,
    onRequest: (fn: () => void) => {
      afterRequest = fn;
    },
  };
}
describe("durable ERP polling and gift actions", () => {
  it("does not mark ordinary products or unknown printed numbers as gift-related", async () => {
    for (const remark of ["MAC:80:10:06:11:22:33", "80100999"]) {
      const h = integrationFixture();
      h.hit.remark = remark;
      await h.run();
      expect(h.card().status).toBe("ACTIVE");
      expect(
        h.settings().get("commerce_gift_erp_review_3_1").value,
      ).toMatchObject({ giftRelated: false, cardNos: [] });
      expect(
        h.audits().find((x) => x.action === "GIFT_ERP_REVIEW").afterJson
          .giftRelated,
      ).toBe(false);
    }
  });
  it("keeps an existing card's failed action visible and includes its order and card number", async () => {
    const h = integrationFixture();
    h.card().status = "VOID";
    await h.run();
    expect(
      h.settings().get("commerce_gift_erp_review_3_1").value,
    ).toMatchObject({
      giftRelated: true,
      cardNos: ["80100611"],
      orderNo: "SYNTHETIC-ORDER",
      orderId: "2",
    });
    expect(h.card().status).toBe("VOID");
  });
  it("keeps prior frozen-card conflicts visible without unfreezing or re-matching", async () => {
    const h = integrationFixture();
    await h.run();
    h.data.ts = "2";
    h.data.items = [{ sku_id: "SKU", qty: 2, outer_oi_id: "line" }];
    await h.run();
    expect(
      h.settings().get("commerce_gift_erp_review_3_1").value,
    ).toMatchObject({ giftRelated: true, cardNos: ["80100611"] });
    expect(h.card().status).toBe("FROZEN");
  });
  it("can prove a gift association for an unknown status while retaining manual review", async () => {
    const h = integrationFixture();
    Object.assign(h.data, {
      status: "Unknown",
      shop_status: "UNKNOWN",
      good_status: "UNKNOWN",
    });
    await h.run();
    expect(
      h.settings().get("commerce_gift_erp_review_3_1").value,
    ).toMatchObject({ giftRelated: true, cardNos: ["80100611"] });
    expect(h.card().status).toBe("ACTIVE");
  });
  it("accepts an explicitly empty offline result but refuses unknown malformed lists", async () => {
    const h = integrationFixture();
    Object.assign(h.settings().get(giftErpConfigKey).value, {
      allShops: true,
      shopIds: [],
    });
    h.settings().set(giftErpCursorKey, {
      key: giftErpCursorKey,
      value: { turn: 1 },
      updatedAt: new Date(),
    });
    h.reply({ datas: null, has_next: false, data_count: 0 });
    await h.run();
    expect(h.settings().get(giftErpCursorKey).value.lastError).toBe("");
    expect(h.settings().get(giftErpCursorKey).value.turn).toBe(2);
    h.reply({ datas: null, has_next: true, data_count: 0 });
    await h.run();
    expect(h.settings().get(giftErpCursorKey).value.lastError).toBeTruthy();
  });
  it("polls all current and future shops without a fixed allowlist and retains scope cursors", async () => {
    const h = integrationFixture();
    Object.assign(h.settings().get(giftErpConfigKey).value, {
      allShops: true,
      shopIds: [],
    });
    await h.run();
    expect(h.card().status).toBe("FROZEN");
    expect(
      h.audits().find((x) => x.action === "GIFT_ERP_HOLD").afterJson,
    ).toMatchObject({ status: "FROZEN", erpStatus: "WaitConfirm" });
    const biz = JSON.parse(
      new URLSearchParams(h.request.mock.calls[0]![1].body).get("biz")!,
    );
    expect(biz).not.toHaveProperty("shop_id");
    expect(h.settings().get(giftErpCursorKey).value.cursors.all_false).toBe(1);
  });
  it("polls offline shop zero explicitly and proves its original outbound", async () => {
    const h = integrationFixture();
    Object.assign(h.settings().get(giftErpConfigKey).value, {
      allShops: true,
      shopIds: [],
    });
    h.settings().set(giftErpCursorKey, {
      key: giftErpCursorKey,
      value: { turn: 1 },
      updatedAt: new Date(),
    });
    h.data.shop_id = 0;
    h.hit.shop_id = 0;
    h.ship.shop_id = 0;
    await h.run();
    expect(h.card().status).toBe("FROZEN");
    const requests = h.request.mock.calls.map((call) => ({
      url: String(call[0]),
      biz: JSON.parse(new URLSearchParams(call[1].body).get("biz")!),
    }));
    for (const request of requests.filter((x) => !x.url.includes("skusn")))
      expect(request.biz).toMatchObject({ shop_id: 0, is_offline_shop: true });
    expect(h.settings().get(giftErpCursorKey).value.cursors.offline_false).toBe(
      1,
    );
  });
  it("refuses a malformed all-shop source without advancing or changing cards", async () => {
    const h = integrationFixture();
    Object.assign(h.settings().get(giftErpConfigKey).value, {
      allShops: true,
      shopIds: [],
    });
    h.data.shop_id = undefined;
    await h.run();
    expect(h.card().status).toBe("ACTIVE");
    expect(h.settings().get(giftErpCursorKey).value.lastError).toBeTruthy();
    expect(h.audits()).toHaveLength(0);
  });
  it("freezes, ignores replay, releases and finally voids while keeping source data private", async () => {
    const h = integrationFixture();
    await h.run();
    expect(h.card().status).toBe("FROZEN");
    expect(h.audits().filter((x) => x.action === "GIFT_ERP_HOLD")).toHaveLength(
      1,
    );
    await h.run();
    expect(h.audits().filter((x) => x.action === "GIFT_ERP_HOLD")).toHaveLength(
      1,
    );
    h.data.ts = "2";
    h.data.shop_status = "CLOSED";
    await h.run();
    expect(h.card().status).toBe("ACTIVE");
    h.data.ts = "3";
    h.data.shop_status = "WAIT_SELLER_AGREE";
    await h.run();
    expect(h.card().status).toBe("FROZEN");
    h.data.ts = "4";
    h.data.shop_status = "WAIT_SELLER_CONFIRM_GOODS";
    h.data.good_status = "SELLER_RECEIVED";
    h.data.status = "Confirmed";
    await h.run();
    expect(h.card().status).toBe("VOID");
    h.data.ts = "5";
    h.data.shop_status = "CLOSED";
    h.data.good_status = "BUYER_RECEIVED";
    await h.run();
    expect(h.card().status).toBe("VOID");
    expect(JSON.stringify([...h.settings().values()])).not.toContain(
      "synthetic-token",
    );
    expect(JSON.stringify(h.audits())).not.toContain("synthetic-secret");
  });
  it("persists an unambiguous matching failure and retries from a fresh ERP read", async () => {
    const h = integrationFixture();
    h.hit.remark = "MAC:80:10:06:11:22:33";
    await h.run();
    expect(h.card().status).toBe("ACTIVE");
    expect(h.settings().has("commerce_gift_erp_review_3_1")).toBe(true);
    expect(h.settings().get(giftErpCursorKey).value.cursors["3_false"]).toBe(1);
    h.hit.remark = "80100611";
    await h.run();
    expect(h.card().status).toBe("FROZEN");
    expect(h.settings().has("commerce_gift_erp_review_3_1")).toBe(false);
  });
  it("honors a pause saved while the ERP request is in flight", async () => {
    const h = integrationFixture();
    h.onRequest(() => {
      const config = h.settings().get(giftErpConfigKey);
      config.value.enabled = false;
      config.updatedAt = new Date(config.updatedAt.valueOf() + 1000);
    });
    await h.run();
    expect(h.card().status).toBe("ACTIVE");
    expect(h.audits()).toHaveLength(0);
  });
  it("is disabled by default and on the US site", async () => {
    const h = integrationFixture();
    h.settings().delete(giftErpConfigKey);
    await h.run();
    expect(h.request).not.toHaveBeenCalled();
    vi.stubEnv("DEPLOYMENT_SITE", "us");
    await h.run();
    expect(h.request).not.toHaveBeenCalled();
  });
});

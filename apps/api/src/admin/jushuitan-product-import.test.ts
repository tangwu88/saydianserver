import { afterEach, describe, expect, it, vi } from "vitest";
import {
  importJushuitanProductBySku,
  lookupJushuitanAssignments,
} from "./jushuitan-product-import";

function providerResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  } as Response;
}

function fixture(publicConfig: Record<string, unknown> = {}) {
  const saved = {
    id: "00000000-0000-4000-8000-000000000101",
    source: "ERP",
    erpItemId: "ITEM-001",
    name: "赛电智能手表",
    gallery: ["https://cdn.example.invalid/watch-main.jpg"],
    tags: ["健康", "手表"],
    skus: [
      {
        id: "00000000-0000-4000-8000-000000000102",
        erpSkuId: "ERP-SKU-001",
        stock: 7,
      },
    ],
  };
  const tx = {
    commerceProduct: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: saved.id }),
      findUniqueOrThrow: vi.fn().mockResolvedValue(saved),
    },
    commerceSku: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const prisma = {
    integrationConfig: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ state: "CONFIGURED", publicConfig }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: vi.fn(async (run: (client: typeof tx) => unknown) => run(tx)),
  };
  const secrets = {
    resolve: vi.fn().mockResolvedValue({
      appKey: "synthetic-app-key",
      appSecret: "synthetic-app-secret",
      accessToken: "synthetic-access-token",
    }),
  };
  return { prisma, secrets, tx, saved };
}

const product = {
  sku_id: "ERP-SKU-001",
  i_id: "ITEM-001",
  name: "赛电智能手表",
  short_name: "W8",
  brand: "SAYDIAN",
  sale_price: 1498,
  market_price: 1698,
  cost_price: 800,
  properties_value: "黑色",
  pic_big: "https://cdn.example.invalid/watch-main.jpg",
  pics: ["https://cdn.example.invalid/watch-side.jpg"],
  labels: "健康,手表",
  sku_code: "690000000001",
  category: "血压手表",
  supplier_id: 321,
  enabled: 1,
  stock_disabled: 0,
  weight: 0.2,
  modified: "2026-09-15 10:00:00",
};

const inventory = {
  sku_id: "ERP-SKU-001",
  i_id: "ITEM-001",
  qty: 7,
  order_lock: 2,
  pick_lock: 1,
  virtual_qty: 0,
  modified: "2026-09-15 10:01:00",
};

const productVariant = {
  ...product,
  sku_id: "ERP-SKU-002",
  properties_value: "银色",
  sku_code: "690000000002",
  pic_big: "https://cdn.example.invalid/watch-silver.jpg",
};

const inventoryVariant = {
  ...inventory,
  sku_id: "ERP-SKU-002",
  qty: 4,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("administrator direct Jushuitan product import", () => {
  it("splits 21 exact SKU lookups into provider batches of at most 20", async () => {
    const h = fixture();
    const ids = Array.from({ length: 21 }, (_, index) => `SKU-${index}`);
    const fetchMock = vi.fn(async (_url: unknown, options: any) => {
      const request = JSON.parse(options.body);
      const requested = request.sku_ids.split(",");
      expect(requested.length).toBeLessThanOrEqual(20);
      return providerResponse({
        code: 0,
        datas: requested.map((id: string) => ({ ...product, sku_id: id })),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await lookupJushuitanAssignments(
      h.prisma as any,
      h.secrets as any,
      ids,
    );
    expect(result.map((row) => row.erpSkuId)).toEqual(ids);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps R7 and R7y item IDs separate during exact assignment lookups", async () => {
    const h = fixture();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        providerResponse({
          code: 0,
          datas: [
            { ...product, sku_id: "sd-ring-R7y-silver-9", i_id: "sd-ring-R7y" },
            { ...product, sku_id: "sd-ring-R7-black-7", i_id: "sd-ring-R7" },
            { ...product, sku_id: "sd-ring-R7y-silver-90", i_id: "unrelated" },
          ],
        }),
      ),
    );
    const rows = await lookupJushuitanAssignments(
      h.prisma as any,
      h.secrets as any,
      ["sd-ring-R7-black-7", "sd-ring-R7y-silver-9"],
    );
    expect(rows.map((row) => row.erpItemId)).toEqual([
      "sd-ring-R7",
      "sd-ring-R7y",
    ]);
    expect(h.tx.commerceProduct.upsert).not.toHaveBeenCalled();
  });
  it("refuses to guess an assignment when the ERP item ID is missing", async () => {
    const h = fixture();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          providerResponse({ code: 0, datas: [{ ...product, i_id: "" }] }),
        ),
    );
    await expect(
      lookupJushuitanAssignments(h.prisma as any, h.secrets as any, [
        String(product.sku_id),
      ]),
    ).rejects.toThrow("唯一款式编码");
  });
  it.each([0, 1])("preserves local closure on re-import while honoring ERP disabling (%i)", async (enabled) => {
    const h = fixture({ apiBase: "https://openapi.jushuitan.com" });
    h.tx.commerceSku.findUnique.mockResolvedValue({ enabled: false, product: { source: "ERP", erpItemId: product.i_id } } as any);
    const row = { ...product, enabled };
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(providerResponse({ code: 0, data: { datas: [row] } }))
      .mockResolvedValueOnce(providerResponse({ code: 0, data: { datas: [row] } }))
      .mockResolvedValueOnce(providerResponse({ code: 0, data: { datas: [inventory] } })));
    await importJushuitanProductBySku(h.prisma as any, h.secrets as any, { sku: product.sku_id });
    const write = h.tx.commerceSku.upsert.mock.calls[0]![0] as any;
    expect(write.create.enabled).toBe(enabled === 1);
    if (enabled) expect(write.update).not.toHaveProperty("enabled");
    else expect(write.update.enabled).toBe(false);
  });
  it("queries the configured V2 product and inventory APIs by exact SKU before importing", async () => {
    const h = fixture({
      apiBase: "https://openapi.jushuitan.com",
      paths: { sku: "/open/sku/query", inventory: "/open/inventory/query" },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        providerResponse({ code: 0, data: { datas: [product] } }),
      )
      .mockResolvedValueOnce(
        providerResponse({
          code: 0,
          data: { datas: [product, productVariant] },
        }),
      )
      .mockResolvedValueOnce(
        providerResponse({
          code: 0,
          data: { datas: [inventory, inventoryVariant] },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await importJushuitanProductBySku(
      h.prisma as any,
      h.secrets as any,
      {
        sku: " ERP-SKU-001 ",
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      "https://openapi.jushuitan.com/open/sku/query",
    );
    expect(String(fetchMock.mock.calls[1]![0])).toBe(
      "https://openapi.jushuitan.com/open/sku/query",
    );
    expect(String(fetchMock.mock.calls[2]![0])).toBe(
      "https://openapi.jushuitan.com/open/inventory/query",
    );
    const productParams = new URLSearchParams(
      String(fetchMock.mock.calls[0]![1]!.body),
    );
    const familyParams = new URLSearchParams(
      String(fetchMock.mock.calls[1]![1]!.body),
    );
    const inventoryParams = new URLSearchParams(
      String(fetchMock.mock.calls[2]![1]!.body),
    );
    expect(JSON.parse(productParams.get("biz")!)).toEqual({
      sku_ids: "ERP-SKU-001",
      page_index: 1,
      page_size: 20,
      flds: "purchase_price,pics",
      loadSkuBin: true,
    });
    expect(JSON.parse(familyParams.get("biz")!)).toEqual({
      i_ids: ["ITEM-001"],
      page_index: 1,
      page_size: 100,
      flds: "purchase_price,pics",
      loadSkuBin: true,
    });
    expect(JSON.parse(inventoryParams.get("biz")!)).toEqual({
      sku_ids: "ERP-SKU-001,ERP-SKU-002",
      page_index: 1,
      page_size: 100,
      has_lock_qty: true,
    });
    expect(productParams.get("sign")).toMatch(/^[0-9a-f]{32}$/);
    expect(
      h.tx.commerceProduct.findUnique.mock.invocationCallOrder[0],
    ).toBeGreaterThan(fetchMock.mock.invocationCallOrder[2]!);
    expect(h.tx.commerceProduct.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          source: "ERP",
          erpItemId: "ITEM-001",
          name: "赛电智能手表",
          displayName: "赛电智能手表",
          subtitle: "W8",
          brand: "SAYDIAN",
          gallery: [
            "https://cdn.example.invalid/watch-main.jpg",
            "https://cdn.example.invalid/watch-side.jpg",
          ],
          tags: ["健康", "手表"],
          status: "DRAFT",
        }),
      }),
    );
    expect(h.tx.commerceSku.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          erpSkuId: "ERP-SKU-001",
          salePriceCents: 149800,
          marketPriceCents: 169800,
          costPriceCents: 80000,
          stock: 7,
          barcode: "690000000001",
          weightGrams: 200,
        }),
      }),
    );
    expect(h.tx.commerceSku.upsert).toHaveBeenCalledTimes(2);
    for (const [write] of h.tx.commerceSku.upsert.mock.calls as unknown as [{ create: Record<string, unknown>; update: Record<string, unknown> }][]) {
      expect(write.create.enabled).toBe(true);
      expect(write.update).not.toHaveProperty("enabled");
    }
    expect(h.tx.commerceSku.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          erpSkuId: "ERP-SKU-002",
          specification: "银色",
          stock: 4,
        }),
      }),
    );
    expect(h.tx.commerceSku.updateMany).toHaveBeenCalledWith({
      where: {
        productId: h.saved.id,
        erpSkuId: { notIn: ["ERP-SKU-001", "ERP-SKU-002"] },
      },
      data: { enabled: false, stock: 0 },
    });
    expect(result).toMatchObject({
      id: h.saved.id,
      erpLookup: {
        requestedSku: "ERP-SKU-001",
        erpItemId: "ITEM-001",
        skuCount: 2,
        product: { category: "血压手表", supplier_id: 321 },
        inventory: { qty: 7, order_lock: 2, pick_lock: 1 },
      },
    });
    expect(h.prisma.integrationConfig.updateMany).toHaveBeenCalledWith({
      where: { key: "jushuitan" },
      data: { lastCheckedAt: expect.any(Date), lastError: null },
    });
  });

  it("supports the configured legacy gateway without consulting the local product list for source data", async () => {
    const h = fixture();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        providerResponse({
          code: 0,
          issuccess: true,
          data: { datas: [product] },
        }),
      )
      .mockResolvedValueOnce(
        providerResponse({
          code: 0,
          issuccess: true,
          data: { datas: [product] },
        }),
      )
      .mockResolvedValueOnce(
        providerResponse({
          code: 0,
          issuccess: true,
          data: { inventorys: [inventory] },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await importJushuitanProductBySku(h.prisma as any, h.secrets as any, {
      sku: "ERP-SKU-001",
    });

    const productUrl = new URL(String(fetchMock.mock.calls[0]![0]));
    const familyUrl = new URL(String(fetchMock.mock.calls[1]![0]));
    const inventoryUrl = new URL(String(fetchMock.mock.calls[2]![0]));
    expect(productUrl.origin + productUrl.pathname).toBe(
      "https://open.erp321.com/api/open/query.aspx",
    );
    expect(productUrl.searchParams.get("method")).toBe("sku.query");
    expect(familyUrl.searchParams.get("method")).toBe("sku.query");
    expect(inventoryUrl.searchParams.get("method")).toBe("inventory.query");
    expect(productUrl.searchParams.get("sign")).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      sku_ids: "ERP-SKU-001",
      page_index: 1,
      page_size: 20,
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body))).toEqual({
      i_ids: ["ITEM-001"],
      page_index: 1,
      page_size: 100,
    });
    expect(h.prisma.$transaction).toHaveBeenCalledOnce();
  });

  it.each(["legacy", "v2"])("imports zero stock after a successful empty inventory query (%s)", async (mode) => {
    const h = fixture(mode === "v2" ? { paths: { sku: "/open/sku/query" } } : {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        providerResponse({ code: 0, data: { datas: [product] } }),
      )
      .mockResolvedValueOnce(
        providerResponse({ code: 0, data: { datas: [product] } }),
      )
      .mockResolvedValueOnce(
        providerResponse({ code: 0, data: { datas: [] } }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await importJushuitanProductBySku(h.prisma as any, h.secrets as any, { sku: "ERP-SKU-001" });
    expect(h.tx.commerceSku.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { erpSkuId: "ERP-SKU-001" },
      create: expect.objectContaining({ stock: 0, enabled: true }),
      update: expect.objectContaining({ stock: 0 }),
    }));
    expect(result.erpLookup).toMatchObject({ zeroStockSkuIds: ["ERP-SKU-001"], inventory: {}, inventories: [] });
    expect(h.prisma.$transaction).toHaveBeenCalledOnce();
  });

  it.each([false, true])("keeps every sibling SKU and only defaults absent inventory to zero (requested missing: %s)", async (requestedMissing) => {
    const h = fixture();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(providerResponse({ code: 0, datas: [product] }))
      .mockResolvedValueOnce(providerResponse({ code: 0, datas: [product, productVariant] }))
      .mockResolvedValueOnce(providerResponse({ code: 0, inventorys: [requestedMissing ? inventoryVariant : inventory] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await importJushuitanProductBySku(h.prisma as any, h.secrets as any, { sku: "ERP-SKU-001" });
    const writes = h.tx.commerceSku.upsert.mock.calls as unknown as [{create: Record<string, unknown>}][];
    expect(writes.map(([call]) => [call.create.erpSkuId, call.create.stock])).toEqual([
      ["ERP-SKU-001", requestedMissing ? 0 : 7],
      ["ERP-SKU-002", requestedMissing ? 4 : 0],
    ]);
    expect(result.erpLookup).toMatchObject({ skuCount: 2, zeroStockSkuIds: [requestedMissing ? "ERP-SKU-001" : "ERP-SKU-002"] });
    expect(result.erpLookup.inventory).toEqual(requestedMissing ? {} : expect.objectContaining({ qty: 7 }));
  });

  it.each(["authorization", "http", "network", "malformed", "missing-list", "missing-id", "invalid-quantity", "incomplete-page"])("does not treat inventory %s failure as zero stock or write any product", async (failure) => {
    const h = fixture();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(providerResponse({ code: 0, datas: [product] }))
      .mockResolvedValueOnce(providerResponse({ code: 0, datas: [product, productVariant] }));
    if (failure === "network") fetchMock.mockRejectedValueOnce(new Error("synthetic timeout"));
    else if (failure === "malformed") fetchMock.mockResolvedValueOnce({ ok: true, status: 200, text: async () => "not json" });
    else fetchMock.mockResolvedValueOnce(providerResponse(
      failure === "authorization" ? { code: 100, msg: "synthetic private diagnostic" } :
      failure === "http" ? { code: 0, datas: [] } :
      failure === "missing-list" ? { code: 0, data: {} } :
      failure === "missing-id" ? { code: 0, inventorys: [{}] } :
      failure === "invalid-quantity" ? { code: 0, inventorys: [{ ...inventory, qty: "invalid" }] } :
      { code: 0, inventorys: [], has_next: true },
      failure === "http" ? 503 : 200,
    ));
    vi.stubGlobal("fetch", fetchMock);
    await expect(importJushuitanProductBySku(h.prisma as any, h.secrets as any, { sku: "ERP-SKU-001" })).rejects.toThrow();
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.tx.commerceSku.upsert).not.toHaveBeenCalled();
  });

  it("keeps unconfigured or unauthorized ERP access explicit", async () => {
    const unconfigured = fixture();
    unconfigured.prisma.integrationConfig.findUnique.mockResolvedValueOnce({
      state: "UNCONFIGURED",
      publicConfig: {},
    } as any);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      importJushuitanProductBySku(
        unconfigured.prisma as any,
        unconfigured.secrets as any,
        {
          sku: "ERP-SKU-001",
        },
      ),
    ).rejects.toThrow("尚未配置");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(unconfigured.prisma.$transaction).not.toHaveBeenCalled();

    const unauthorized = fixture();
    const deniedFetch = vi
      .fn()
      .mockResolvedValue(providerResponse({ code: 190, msg: "无权限" }));
    vi.stubGlobal("fetch", deniedFetch);
    await expect(
      importJushuitanProductBySku(
        unauthorized.prisma as any,
        unauthorized.secrets as any,
        {
          sku: "ERP-SKU-001",
        },
      ),
    ).rejects.toThrow("错误码 190");
    expect(unauthorized.prisma.$transaction).not.toHaveBeenCalled();
  });
});

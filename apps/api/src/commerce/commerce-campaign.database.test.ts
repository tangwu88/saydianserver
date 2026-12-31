import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, it } from "vitest";
import { CommerceCampaignController } from "../admin/commerce-campaign.controller";
import { CommerceStoreService } from "./commerce-store.service";
import { PrismaService } from "../common/prisma.service";

it.skipIf(process.env.RUN_CAMPAIGN_DB !== "1")(
  "pages by product and returns every eligible sibling of a matching SKU",
  async () => {
    if (!["127.0.0.1", "localhost"].includes(new URL(process.env.DATABASE_URL!).hostname))
      throw new Error("Requires a local test database");
    const db = new PrismaClient();
    const admin = new CommerceCampaignController(db as PrismaService);
    const key = randomUUID();
    try {
      for (let i = 0; i < 13; i++) {
        const erpItemId = key + "-" + i;
        await db.commerceProduct.create({ data: {
          name: erpItemId, erpItemId, status: "PUBLISHED", sort: 13-i,
          skus: { create: Array.from({ length: i === 0 ? 63 : 1 }, (_, n) => ({
            erpItemId, erpSkuId: erpItemId + "-" + n, specification: key + "-尺寸" + n,
            salePriceCents: 900, stock: 0, enabled: n !== 62,
          })) },
        } });
      }
      const first = await admin.products(key, "1");
      const second = await admin.products(key, "2");
      expect(first.total).toBe(13);
      expect(first.items).toHaveLength(12);
      expect(second.items).toHaveLength(1);
      expect(new Set([...first.items, ...second.items].map(p => p.id)).size).toBe(13);
      for (const term of [key + "-尺寸61", (key + "-0-61").toUpperCase()]) {
        const match = await admin.products(term);
        expect(match.total).toBe(1);
        expect(match.items[0]!.skus).toHaveLength(62);
      }
      expect((await admin.products(key + "-尺寸62")).total).toBe(0);
    } finally {
      await db.$disconnect();
    }
  },
);

it.skipIf(process.env.RUN_CAMPAIGN_DB !== "1")(
  "honors campaign rules from publication through order cancellation in PostgreSQL",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname))
      throw new Error("Requires a local test database");
    const db = new PrismaClient(),
      admin = new CommerceCampaignController(db as PrismaService),
      store = new CommerceStoreService(db as PrismaService);
    try {
      const key = randomUUID();
      const user = await db.user.create({ data: { nickname: "Campaign QA" } });
      const address = await db.commerceAddress.create({
        data: {
          userId: user.id,
          name: "Test",
          mobile: "00000000000",
          countryCode: "CN",
          province: "Test",
          city: "Test",
          district: "Test",
          detail: "Test",
        },
      });
      const product = await db.commerceProduct.create({
        data: {
          name: key,
          erpItemId: key,
          status: "PUBLISHED",
          gallery: [],
          tags: [],
          skus: {
            create: {
              erpSkuId: key,
              erpItemId: key,
              salePriceCents: 1200,
              stock: 20,
            },
          },
        },
        include: { skus: true },
      });
      const skuId = product.skus[0]!.id;
      const form = {
        name: "Limited sale",
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
        offers: [{ skuId, priceCents: 999, minimum: 2, maximum: 2, quota: 2 }],
      };
      const publish = await Promise.allSettled([
        admin.create(form),
        admin.create(form),
      ]);
      expect(publish.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const campaign = (await admin.list()).find((c) =>
        c.offers.some((o) => o.skuId === skuId),
      )!;
      expect((await store.product(product.id)).skus[0]).toMatchObject({
        salePriceCents: 999,
        marketPriceCents: 1200,
        stock: 2,
        promotion: { name: "Limited sale" },
      });
      expect(
        (await store.listProducts({ keyword: key })).items[0],
      ).toMatchObject({ priceCents: 999, promotion: { minimum: 2 } });
      const input = {
        items: [{ skuId, quantity: 2 }],
        addressId: address.id,
        idempotencyKey: randomUUID(),
      };
      await expect(
        store.previewOrder(user.id, {
          ...input,
          items: [{ skuId, quantity: 1 }],
        }),
      ).rejects.toThrow("限购");
      const preview = await store.previewOrder(user.id, input);
      expect(preview.quote.payableCents).toBe(1998);
      const attempts = await Promise.allSettled([
        store.createOrder(user.id, input),
        store.createOrder(user.id, { ...input, idempotencyKey: randomUUID() }),
      ]);
      expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
      const saved = await db.commerceOrder.findFirstOrThrow({
        where: { userId: user.id },
        include: { items: true },
      });
      expect(saved.items[0]).toMatchObject({
        unitPriceCents: 999,
        campaignOfferId: campaign.offers[0]!.id,
      });
      expect((await store.product(product.id)).skus[0]!.stock).toBe(0);
      await expect(
        store.createOrder(user.id, { ...input, idempotencyKey: randomUUID() }),
      ).rejects.toThrow("活动库存不足");
      let version = campaign.version;
      const edit = (changes: Partial<typeof form>) =>
        admin.edit(campaign.id, { ...form, ...changes, version });
      const discounted = { ...form.offers[0]!, priceCents: 650, quota: 6, minimum: 1 };
      await expect(edit({ offers: [{ ...discounted, quota: 1 }] })).rejects.toThrow("已占用");
      const attemptsToEdit = await Promise.allSettled([
        edit({ offers: [discounted] }), edit({ offers: [discounted] }),
      ]);
      expect(attemptsToEdit.filter(r => r.status === "fulfilled")).toHaveLength(1);
      version++;
      expect((await store.product(product.id)).skus[0]).toMatchObject({ salePriceCents: 650, stock: 4 });
      const next = await store.createOrder(user.id, { ...input, idempotencyKey: randomUUID() });
      expect(next.items[0]).toMatchObject({ unitPriceCents: 650, campaignOfferId: campaign.offers[0]!.id });
      const second = await db.commerceSku.create({ data: {
        productId: product.id, erpItemId: key, erpSkuId: key + "-second", salePriceCents: 1200, stock: 5,
      } });
      await edit({ offers: [{ ...discounted, skuId: second.id }] });
      version++;
      expect((await store.product(product.id)).skus.find(s => s.id === skuId)?.salePriceCents).toBe(1200);
      expect(await db.commerceOrderItem.findFirstOrThrow({ where: { orderId: saved.id } }))
        .toMatchObject({ unitPriceCents: 999, campaignOfferId: campaign.offers[0]!.id });
      await store.cancelOrder(user.id, saved.id);
      await edit({ offers: [discounted] });
      version++;
      expect((await store.product(product.id)).skus.find(s => s.id === skuId)?.stock).toBe(4);
      const past = { startsAt: new Date(Date.now()-120_000).toISOString(), endsAt: new Date(Date.now()-60_000).toISOString() };
      await edit(past);
      version++;
      await edit({ ...past, name: "Updated ended campaign" });
      version++;
      await edit({ offers: [discounted] });
      version++;
      await admin.stop(campaign.id);
      version++;
      await edit({ name: "Updated stopped campaign" });
      expect((await store.product(product.id)).skus.find(s => s.id === skuId)).toMatchObject({
        salePriceCents: 1200,
        stock: 20,
      });
    } finally {
      await db.$disconnect();
    }
  },
);

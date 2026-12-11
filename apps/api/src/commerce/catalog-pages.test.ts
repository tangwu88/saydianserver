import { NotFoundException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CatalogPagesController,
  MallRobotsController,
} from "./catalog-pages.controller";
import { catalogPath, cnOrigin } from "./catalog-pages";
import type { CommerceStoreService } from "./commerce-store.service";

const id = "11111111-1111-4111-8111-111111111111";
const category = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "智能戒指",
};
const skus = [
  {
    specification: "金色，7号",
    salePriceCents: 108880,
    stock: 3,
    enabled: true,
  },
  {
    specification: "金色，8号",
    salePriceCents: 109990,
    stock: 0,
    enabled: true,
  },
];
function setup() {
  vi.stubEnv("DEPLOYMENT_SITE", "cn");
  const product = {
    id,
    name: "赛电戒指 <R>",
    subtitle: null,
    coverImage: null,
    brand: "赛电",
    skus,
    category: { ...category, enabled: true },
    detailHtml: "<p>磁吸充电</p>",
    erpItemId: "INTERNAL-ITEM",
  };
  const store = {
    markets: vi.fn().mockResolvedValue({
      markets: [
        {
          countryCode: "CN",
          currency: "CNY",
          currencyExponent: 2,
          commerceEnabled: true,
        },
      ],
    }),
    catalogCategories: vi.fn().mockResolvedValue([category]),
    listProducts: vi.fn().mockResolvedValue({
      items: [{ ...product, priceCents: 108880, defaultSku: skus[0] }],
      total: 25,
      page: 1,
      pageSize: 24,
    }),
    product: vi.fn().mockResolvedValue(product),
    catalogSitemapCount: vi.fn().mockResolvedValue(1),
    catalogSitemapIds: vi.fn().mockResolvedValue([{ id }]),
  };
  return {
    store,
    pages: new CatalogPagesController(store as unknown as CommerceStoreService),
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("China public catalog", () => {
  it("links to the same canonical product, category and next page without JavaScript", async () => {
    const { pages } = setup();
    const html = await pages.catalog();
    expect(html).toContain('href="' + catalogPath + "product/" + id + '/"');
    expect(html).toContain(
      'href="' + catalogPath + "category/" + category.id + '/"',
    );
    expect(html).toContain('rel="next" href="' + catalogPath + '?page=2"');
    expect(await pages.category(category.id)).toContain(
      'href="' + cnOrigin + catalogPath + "category/" + category.id + '/"',
    );
  });

  it("renders only public facts and matches per-variant prices and availability to visible rows", async () => {
    const { pages, store } = setup();
    const html = await pages.product(id);
    expect(html).toContain("赛电戒指 &lt;R&gt;");
    expect(html).toContain("磁吸充电");
    expect(html).toContain("配色包括金色，尺码包括 7、8 号");
    expect(html).toContain("规格售价</span> ¥1,088.80 – ¥1,099.90");
    expect(html).not.toContain("INTERNAL-ITEM");
    expect(html).toContain(
      'href="/global/saidian-mall/#/pages/product/index?id=' + id + '"',
    );
    for (const token of ["1,088.80", "1,099.90", "有货", "暂时缺货"])
      expect(html).toContain(token);
    const graph = JSON.parse(
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]!,
    )["@graph"];
    expect(
      graph.find((node: any) => node["@type"] === "Product").offers,
    ).toMatchObject([
      {
        price: "1088.80",
        priceCurrency: "CNY",
        availability: "https://schema.org/InStock",
      },
      { price: "1099.90", availability: "https://schema.org/OutOfStock" },
    ]);
    store.markets.mockResolvedValue({ markets: [] });
    expect(await pages.product(id)).not.toContain('"offers"');
  });

  it("rejects unknown categories, malformed IDs, out-of-range pages and unpublished products", async () => {
    const { pages, store } = setup();
    expect(() => pages.catalog("0")).toThrow(NotFoundException);
    expect(() => pages.category("wrong")).toThrow(NotFoundException);
    await expect(pages.category(id)).rejects.toThrow(NotFoundException);
    store.listProducts.mockResolvedValue({
      items: [],
      total: 0,
      page: 2,
      pageSize: 24,
    });
    await expect(pages.catalog("2")).rejects.toThrow(NotFoundException);
    store.product.mockRejectedValue(new NotFoundException());
    await expect(pages.product(id)).rejects.toThrow(NotFoundException);
  });

  it("advertises only public catalog URLs and paginates large sitemaps", async () => {
    const { pages, store } = setup();
    expect(new MallRobotsController().robots()).toContain(
      cnOrigin + catalogPath + "sitemap.xml",
    );
    const sitemap = await pages.sitemap();
    expect(sitemap).toContain(catalogPath + "product/" + id + "/</loc>");
    expect(sitemap).not.toMatch(/#|orders|checkout|profile/);
    store.catalogSitemapCount.mockResolvedValue(5001);
    expect(await pages.sitemap()).toContain("sitemap.xml?page=2</loc>");
    expect(await pages.sitemap("2")).not.toContain("category/");
    expect(store.catalogSitemapIds).toHaveBeenLastCalledWith(5000, 5000);
    await expect(pages.sitemap("3")).rejects.toThrow(NotFoundException);
    vi.stubEnv("DEPLOYMENT_SITE", "us");
    expect(() => pages.catalog()).toThrow(NotFoundException);
    expect(() => new MallRobotsController().robots()).toThrow(
      NotFoundException,
    );
  });
});

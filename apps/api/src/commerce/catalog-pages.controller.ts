import {
  ArgumentsHost,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  UseFilters,
} from "@nestjs/common";
import type { Response } from "express";
import { isUuid } from "../common/crypto";
import { RawResponse } from "../common/raw-response.decorator";
import { CommerceStoreService } from "./commerce-store.service";
import {
  catalogPath,
  categoryPath,
  cnOrigin,
  productPath,
  renderCatalog,
  renderProduct,
  sitemapXml,
} from "./catalog-pages";

function requireChinaCatalog() {
  if (process.env.DEPLOYMENT_SITE === "us") throw new NotFoundException();
}

function pageNumber(value?: string) {
  if (value === undefined) return 1;
  if (
    typeof value !== "string" ||
    !/^[1-9]\d{0,4}$/.test(value) ||
    Number(value) > 10000
  ) {
    throw new NotFoundException("这页商品不存在");
  }
  return Number(value);
}

@Catch(NotFoundException)
class CatalogNotFound implements ExceptionFilter {
  catch(_exception: NotFoundException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    response
      .status(404)
      .set("Cache-Control", "no-store")
      .set("X-Robots-Tag", "noindex")
      .type("html")
      .send(
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>未找到商品页面 | 赛电商城</title><main><h1>未找到商品页面</h1><p>商品可能已下架，或链接已失效。</p><a href="/global/saidian-mall/">返回商城</a></main></html>',
      );
  }
}

@Controller("global/saidian-mall/catalog")
@UseFilters(CatalogNotFound)
@RawResponse()
export class CatalogPagesController {
  constructor(private readonly store: CommerceStoreService) {}

  private async market() {
    const { markets } = await this.store.markets();
    return markets.find(
      (item) => item.countryCode === "CN" && item.commerceEnabled,
    );
  }

  private async list(page: number, categoryId?: string) {
    const categories = await this.store.catalogCategories();
    const category = categories.find((item) => item.id === categoryId);
    if (categoryId && !category)
      throw new NotFoundException("该分类暂无在售商品");
    const [data, market] = await Promise.all([
      this.store.listProducts({
        page,
        pageSize: 24,
        sort: "newest",
        ...(categoryId ? { categoryId } : {}),
      }),
      this.market(),
    ]);
    if (page > 1 && !data.items.length)
      throw new NotFoundException("这页商品不存在");
    return renderCatalog(data, categories, market, category);
  }

  @Get()
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "public, max-age=0, must-revalidate")
  catalog(@Query("page") page?: string) {
    requireChinaCatalog();
    return this.list(pageNumber(page));
  }

  @Get("category/:id")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "public, max-age=0, must-revalidate")
  category(@Param("id") id: string, @Query("page") page?: string) {
    requireChinaCatalog();
    if (!isUuid(id)) throw new NotFoundException("商品分类不存在");
    return this.list(pageNumber(page), id);
  }

  @Get("product/:id")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "public, max-age=0, must-revalidate")
  async product(@Param("id") id: string) {
    requireChinaCatalog();
    if (!isUuid(id)) throw new NotFoundException("商品不存在");
    const [product, market] = await Promise.all([
      this.store.product(id),
      this.market(),
    ]);
    return renderProduct(product, market);
  }

  @Get("sitemap.xml")
  @Header("Content-Type", "application/xml; charset=utf-8")
  @Header("Cache-Control", "public, max-age=300")
  async sitemap(@Query("page") rawPage?: string) {
    requireChinaCatalog();
    const page = pageNumber(rawPage);
    const shardSize = 5000;
    const total = await this.store.catalogSitemapCount();
    const pages = Math.max(1, Math.ceil(total / shardSize));
    if (rawPage === undefined && pages > 1) {
      return sitemapXml(
        Array.from(
          { length: pages },
          (_, i) => catalogPath + "sitemap.xml?page=" + (i + 1),
        ),
        true,
      );
    }
    if (page > pages) throw new NotFoundException();
    const categories = page === 1 ? await this.store.catalogCategories() : [];
    const products = await this.store.catalogSitemapIds(
      (page - 1) * shardSize,
      shardSize,
    );
    return sitemapXml([
      ...(page === 1 ? [catalogPath] : []),
      ...categories.map((c) => categoryPath(c.id)),
      ...products.map((p) => productPath(p.id)),
    ]);
  }
}

@Controller()
@RawResponse()
export class MallRobotsController {
  @Get("robots.txt")
  @Header("Content-Type", "text/plain; charset=utf-8")
  @Header("Cache-Control", "public, max-age=300")
  robots() {
    requireChinaCatalog();
    return [
      "User-agent: *",
      "Disallow: /admin/",
      "Disallow: /vip/",
      "Disallow: /global/admin/",
      "Disallow: /api/saydian-app/admin/",
      "Disallow: /global/api/saydian-app/admin/",
      "Sitemap: " + cnOrigin + catalogPath + "sitemap.xml",
      "",
    ].join("\n");
  }
}

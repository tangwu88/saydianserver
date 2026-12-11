import sanitizeHtml from "sanitize-html";
import type { CommerceStoreService } from "./commerce-store.service";

export const mallPath = "/global/saidian-mall/";
export const catalogPath = mallPath + "catalog/";
export const cnOrigin = "https://app.saydian.cn";
const official = "https://www.saydian.cn";
const modelPages: Record<string, string> = {
  "17e342cb-b1da-4725-a046-8a7c7bb67b52": "w9s",
  "990a4300-7a19-4048-aae0-31147edbc3fb": "w8",
  "c993159c-251b-4214-8a53-54edea993c3d": "w9",
  "52042451-fa1a-4696-bd95-50eada971b2a": "w8u",
  "9f4ae453-a3da-4086-8a4e-e41844b16a85": "r8",
  "ca70635e-810a-47bb-ba05-ecc162fbf1c4": "r7u",
  "6478cf28-1357-4a55-9237-cbedddb3a72c": "r7pro",
};
type Product = Awaited<ReturnType<CommerceStoreService["product"]>>;
type Catalog = Awaited<ReturnType<CommerceStoreService["listProducts"]>>;
type Category = { id: string; name: string };
export type CatalogMarket = { currency: string; currencyExponent: number };
type Crumb = { name: string; path: string };

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const productPath = (id: string) =>
  catalogPath + "product/" + encodeURIComponent(id) + "/";
export const categoryPath = (id: string) =>
  catalogPath + "category/" + encodeURIComponent(id) + "/";
const pagePath = (path: string, page: number) =>
  page > 1 ? path + "?page=" + page : path;
const catalogCrumb = { name: "商品目录", path: catalogPath };

function photo(value: string | null, width: number) {
  if (!value) return "";
  try {
    const url = new URL(value, cnOrigin);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    if (
      url.origin === cnOrigin &&
      /^\/(?:global\/)?api\/saydian-app\/v2\/files\/[a-f0-9-]{36}$/i.test(
        url.pathname,
      ) &&
      !url.search &&
      !url.hash
    ) {
      url.pathname += "/image";
      url.searchParams.set("width", String(width));
    }
    return url.href;
  } catch {
    return "";
  }
}

function displayPrice(cents: number, market: CatalogMarket) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: market.currency,
    minimumFractionDigits: market.currencyExponent,
    maximumFractionDigits: market.currencyExponent,
  }).format(cents / 10 ** market.currencyExponent);
}

function layout(
  title: string,
  description: string,
  path: string,
  crumbs: Crumb[],
  body: string,
  entity: object,
  image = "",
) {
  const canonical = cnOrigin + path;
  const trail = [{ name: "商城首页", path: mallPath }, ...crumbs];
  const graph = [
    {
      "@type": "BreadcrumbList",
      itemListElement: trail.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        item: cnOrigin + c.path,
      })),
    },
    entity,
  ];
  const schema = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }).replace(/</g, "\\u003c");
  const links = trail
    .map((c, index) =>
      index === trail.length - 1
        ? `<span aria-current="page">${escapeHtml(c.name)}</span>`
        : `<a href="${escapeHtml(c.path)}">${escapeHtml(c.name)}</a>`,
    )
    .join(" / ");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} | 赛电官方商城</title><meta name="description" content="${escapeHtml(description)}"><link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:site_name" content="赛电官方商城"><meta property="og:locale" content="zh_CN">${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ""}
<link rel="icon" href="${mallPath}static/saidian-brand-mark.png"><link rel="stylesheet" href="${mallPath}static/public-catalog.css"><script type="application/ld+json">${schema}</script></head>
<body><a class="skip" href="#main">跳到主要内容</a><header><div class="bar"><a class="brand" href="${mallPath}#/"><img src="${mallPath}static/saidian-brand-logo.png" width="126" height="36" alt="赛电商城"></a><nav aria-label="商城导航"><a href="${catalogPath}">商品目录</a><a href="${official}/">赛电官网</a></nav></div></header>
<main id="main"><nav class="crumbs" aria-label="当前位置">${links}</nav>${body}</main>
<footer><a href="${official}/compare/">型号对比</a><a href="${official}/guides/ring-size/">戒指尺码指南</a><a href="${official}/support/">官方服务支持</a></footer></body></html>`;
}

export function renderCatalog(
  data: Catalog,
  categories: Category[],
  market: CatalogMarket | undefined,
  category?: Category,
) {
  const base = category ? categoryPath(category.id) : catalogPath;
  const path = pagePath(base, data.page);
  const title =
    (category?.name || "商城商品目录") +
    (data.page > 1 ? ` · 第 ${data.page} 页` : "");
  const description = category
    ? `浏览赛电商城${category.name}，查看在售商品的规格、价格和供货状态。`
    : "浏览赛电商城的健康手表、智能戒指和配件，查看各款商品的规格、价格与供货状态。";
  const categoryLinks = [{ name: "全部商品", id: "" }, ...categories]
    .map(
      (c) =>
        `<a href="${c.id ? categoryPath(c.id) : catalogPath}"${(category?.id || "") === c.id ? ' aria-current="page"' : ""}>${escapeHtml(c.name)}</a>`,
    )
    .join("");
  const cards = data.items
    .map((item, i) => {
      const src = photo(item.coverImage, 480);
      const price =
        market && item.defaultSku && Number.isSafeInteger(item.priceCents)
          ? (/指模|尺码工具|尺寸测量/.test(item.defaultSku.specification || "")
              ? "尺码工具 "
              : "") +
            displayPrice(item.priceCents, market) +
            " 起"
          : "查看规格";
      return `<li><article><a class="card" href="${productPath(item.id)}">${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(item.name)}" width="480" height="480" loading="${i < 2 ? "eager" : "lazy"}" decoding="async">` : ""}
<h2>${escapeHtml(item.name)}</h2><p>${escapeHtml(price)}</p></a></article></li>`;
    })
    .join("");
  const pages = Math.ceil(data.total / data.pageSize);
  const pagination =
    pages <= 1
      ? ""
      : `<nav class="paging" aria-label="商品翻页">${data.page > 1 ? `<a rel="prev" href="${pagePath(base, data.page - 1)}">上一页</a>` : ""}<span>第 ${data.page} / ${pages} 页</span>${data.page < pages ? `<a rel="next" href="${pagePath(base, data.page + 1)}">下一页</a>` : ""}</nav>`;
  const crumbs = category
    ? [catalogCrumb, { name: category.name, path: base }]
    : [catalogCrumb];
  if (data.page > 1) crumbs.push({ name: `第 ${data.page} 页`, path });
  return layout(
    title,
    description,
    path,
    crumbs,
    `<h1>${escapeHtml(title)}</h1><p class="lead">${escapeHtml(description)}</p><nav class="categories" aria-label="商品分类">${categoryLinks}</nav>${cards ? `<ul class="grid">${cards}</ul>` : "<p>暂无上架商品</p>"}${pagination}`,
    {
      "@type": "ItemList",
      name: title,
      url: cnOrigin + path,
      itemListElement: data.items.map((item, i) => ({
        "@type": "ListItem",
        position: (data.page - 1) * data.pageSize + i + 1,
        name: item.name,
        url: cnOrigin + productPath(item.id),
      })),
    },
  );
}

export function renderProduct(
  product: Product,
  market: CatalogMarket | undefined,
) {
  const title = product.displayName?.trim() || product.name;
  const name = escapeHtml(title);
  const category = product.category?.enabled ? product.category : null;
  const path = productPath(product.id);
  const buy =
    mallPath + "#/pages/product/index?id=" + encodeURIComponent(product.id);
  const src = photo(product.coverImage, 960);
  const specs = product.skus.filter((sku) => sku.enabled);
  const namedSizes = specs.flatMap((sku) => {
    const match = /^([^，,]+)[，,]\s*(\d+(?:\.\d+)?)\s*号$/.exec(
      sku.specification?.trim() || "",
    );
    return match?.[1] && match[2]
      ? [{ color: match[1].trim(), size: Number(match[2]) }]
      : [];
  });
  let variantSummary = specs.length
    ? `共 ${specs.length} 种在售规格，可在下表查看各规格的售价与库存状态。`
    : "当前暂无可选规格。";
  if (
    category?.name === "智能戒指" &&
    namedSizes.length &&
    namedSizes.length === specs.length
  ) {
    const colors = [...new Set(namedSizes.map((variant) => variant.color))];
    const sizes = [...new Set(namedSizes.map((variant) => variant.size))].sort(
      (a, b) => a - b,
    );
    variantSummary = `配色包括${colors.join("、")}，尺码包括 ${sizes.join("、")} 号。各配色可选尺码见下表。`;
  }
  const summary = product.subtitle?.trim() || variantSummary;
  const description = summary.includes(title)
    ? summary
    : `${title}。${summary}`;
  const pricedSpecs = specs.filter(
    (sku) =>
      Number.isSafeInteger(sku.salePriceCents) && sku.salePriceCents >= 0,
  );
  const offers = market
    ? pricedSpecs.map((s) => ({
        "@type": "Offer",
        name: s.specification || "默认规格",
        url: cnOrigin + buy,
        priceCurrency: market.currency,
        price: (s.salePriceCents / 10 ** market.currencyExponent).toFixed(
          market.currencyExponent,
        ),
        availability:
          "https://schema.org/" + (s.stock > 0 ? "InStock" : "OutOfStock"),
      }))
    : [];
  const entity = {
    "@type": "Product",
    "@id": cnOrigin + path + "#product",
    name: title,
    url: cnOrigin + path,
    description,
    ...(product.brand
      ? { brand: { "@type": "Brand", name: product.brand } }
      : {}),
    ...(category ? { category: category.name } : {}),
    ...(src ? { image: src } : {}),
    ...(offers.length ? { offers } : {}),
  };
  const rows = specs
    .map(
      (s) =>
        `<tr><th scope="row">${escapeHtml(s.specification || "默认规格")}</th><td>${market ? displayPrice(s.salePriceCents, market) : "待确认"}</td><td>${s.stock > 0 ? "有货" : "暂时缺货"}</td></tr>`,
    )
    .join("");
  const prices = [
    ...new Set(pricedSpecs.map((sku) => sku.salePriceCents)),
  ].sort((a, b) => a - b);
  const priceLabel = market
    ? prices
        .filter((_, index) => index === 0 || index === prices.length - 1)
        .map((price) => displayPrice(price, market))
        .join(" – ")
    : "";
  const model = modelPages[product.id];
  const safeDetails = sanitizeHtml(product.detailHtml || "", {
    allowedTags: [
      "p",
      "br",
      "ul",
      "ol",
      "li",
      "strong",
      "em",
      "h3",
      "h4",
      "table",
      "tr",
      "tbody",
      "th",
      "td",
    ],
    allowedAttributes: {},
  });
  const hasDetails =
    sanitizeHtml(safeDetails, { allowedTags: [], allowedAttributes: {} })
      .replace(/&nbsp;/g, " ")
      .trim().length > 0;
  const crumbs = [catalogCrumb];
  if (category)
    crumbs.push({ name: category.name, path: categoryPath(category.id) });
  crumbs.push({ name: title, path });
  return layout(
    title,
    description,
    path,
    crumbs,
    `<div class="product">${src ? `<img class="cover" src="${escapeHtml(src)}" alt="${name}" width="600" height="600" fetchpriority="high">` : ""}<div><h1>${name}</h1><p class="lead">${escapeHtml(summary)}</p>${priceLabel ? `<p class="variant-price"><span>规格售价</span> ${escapeHtml(priceLabel)}</p>` : ""}<div class="actions"><a class="buy" href="${buy}">选择规格与购买</a>${model ? `<a href="${official}/products/${model}/">官网型号参数</a>` : ""}</div></div></div>
<section><h2>规格与供货</h2>${rows ? `<table><thead><tr><th scope="col">商品规格</th><th scope="col">售价</th><th scope="col">供货状态</th></tr></thead><tbody>${rows}</tbody></table>` : "<p>暂无可选规格</p>"}</section>${hasDetails ? `<section class="details"><h2>商品介绍</h2>${safeDetails}</section>` : ""}`,
    entity,
    src,
  );
}

export function sitemapXml(paths: string[], index = false) {
  const root = index ? "sitemapindex" : "urlset";
  const item = index ? "sitemap" : "url";
  return (
    `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` +
    paths
      .map(
        (path) =>
          `<${item}><loc>${escapeHtml(cnOrigin + path)}</loc></${item}>`,
      )
      .join("") +
    `</${root}>`
  );
}

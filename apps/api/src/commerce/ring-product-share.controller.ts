import { Controller, Get, Headers, NotFoundException, Param, Res } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { isUuid, safeObject } from '../common/crypto';
import { cnIosStore } from '@saydian/app-contracts';
import { RawResponse } from '../common/raw-response.decorator';
import { escapeShareHtml, shareLanguage } from '../ring-experience/ring-share-presentation';
import { CommerceService } from './commerce.service';

@Controller('global/say-ring/product')
@RawResponse()
export class RingProductShareController {
  constructor(private readonly commerce: CommerceService) {}

  @Get(':id')
  async page(@Param('id') id: string, @Headers('accept-language') language: string | undefined,
    @Res() response: Response) {
    return renderProduct(this.commerce, id, response, shareLanguage(language), 'Say Ring');
  }
}

@Controller('global/saydian-cn/ring/product')
@RawResponse()
export class CnProductShareController {
  constructor(private readonly commerce: CommerceService) {}

  @Get(':id')
  async page(@Param('id') id: string, @Res() response: Response) {
    if (process.env.DEPLOYMENT_SITE === 'us') throw new NotFoundException();
    return renderProduct(this.commerce, id, response, 'zh-Hans', cnIosStore.name);
  }
}

async function renderProduct(commerce: CommerceService, id: string, response: Response,
  locale: 'zh-Hans' | 'en', brand: '赛电SayDian' | 'Say Ring') {
  const zh = locale === 'zh-Hans';
  let name: string;
  let status = 200;
  try {
    if (!isUuid(id)) throw new NotFoundException();
    const item = safeObject(await commerce.publicGet('/storefront/products/' + id));
    name = [item.displayName, item.name].find((v): v is string => typeof v === 'string' && !!v.trim())?.trim()
      || (zh ? '商品详情' : 'Product details');
  } catch (error) {
    if (!(error instanceof NotFoundException)) throw error;
    status = 404;
    name = zh ? '商品已下架或不存在' : 'Product unavailable';
  }
  const title = escapeShareHtml(name + ' · ' + brand);
  const description = brand === '赛电SayDian' ? (status === 200 ? '打开赛电商城，查看商品详情。' : '这件商品已下架或不存在，可返回赛电商城。') : '';
  const nonce = randomBytes(18).toString('base64');
  const path = '/global/saidian-mall/';
  const target = status === 200 ? path + '#/pages/product/index?id=' + encodeURIComponent(id) : path;
  const action = status === 200 ? (zh ? '查看商品' : 'View product') : (zh ? '进入商城' : 'Open the shop');
  response.status(status).set({
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; base-uri 'none'; frame-ancestors 'none'",
  }).type('html').send(`<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
${brand === cnIosStore.name ? `<meta name="apple-itunes-app" content="app-id=${cnIosStore.appleId}">` : ""}
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<meta property="og:title" content="${title}"><meta property="og:type" content="website"><meta property="og:site_name" content="${brand}">
${description ? `<meta name="description" content="${description}"><meta property="og:description" content="${description}">` : ''}
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${title}"></head>
<body><main><h1>${escapeShareHtml(name)}</h1><a id="product" href="${target}">${action}</a></main>
${status === 200 ? `<script nonce="${nonce}">location.replace(document.getElementById("product").href)</script>` : ""}</body></html>`);
}

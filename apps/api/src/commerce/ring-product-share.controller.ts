import { Controller, Get, Headers, NotFoundException, Param, Res } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { isUuid, safeObject } from '../common/crypto';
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
    const locale = shareLanguage(language);
    const zh = locale === 'zh-Hans';
    let name: string;
    let status = 200;
    try {
      if (!isUuid(id)) throw new NotFoundException();
      const item = safeObject(await this.commerce.publicGet('/storefront/products/' + id));
      name = [item.displayName, item.name].find((v): v is string => typeof v === 'string' && !!v.trim())?.trim()
        || (zh ? '商品详情' : 'Product details');
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      status = 404;
      name = zh ? '商品已下架或不存在' : 'Product unavailable';
    }
    const title = escapeShareHtml(name + ' · Say Ring');
    const nonce = randomBytes(18).toString('base64');
    const path = '/global/saidian-mall/?source=say-ring';
    const target = status === 200 ? path + '#/pages/product/index?id=' + encodeURIComponent(id) : path;
    const action = status === 200 ? (zh ? '查看商品' : 'View product') : (zh ? '进入商城' : 'Open the shop');
    response.status(status).set({
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; base-uri 'none'; frame-ancestors 'none'",
    }).type('html').send(`<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<meta property="og:title" content="${title}"><meta property="og:type" content="website"><meta property="og:site_name" content="Say Ring">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${title}"><style nonce="${nonce}">
body{margin:0;background:#f3f7f6;color:#162d31;font:1rem/1.5 system-ui;display:grid;min-height:100svh;place-items:center}
main{width:min(80vw,26rem);padding:1.5rem;background:white;border-radius:20px;overflow-wrap:anywhere}
strong{color:#126a64}h1{font-size:1.4rem;margin:1rem 0 1.5rem}
a{display:block;background:#126a64;color:white;border-radius:14px;padding:.8rem;text-align:center;text-decoration:none}
</style></head>
<body><main><strong>Say Ring</strong><h1>${escapeShareHtml(name)}</h1><a id="product" href="${target}">${action}</a></main>
${status === 200 ? `<script nonce="${nonce}">location.replace(document.getElementById("product").href)</script>` : ""}</body></html>`);
  }
}

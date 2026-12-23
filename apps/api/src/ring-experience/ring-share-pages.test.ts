import { NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommerceService } from '../commerce/commerce.service';
import { CnProductShareController, RingProductShareController } from '../commerce/ring-product-share.controller';
import type { PrismaService } from '../common/prisma.service';
import { RingExperienceService } from './ring-experience.service';
import { RingWebController } from './ring-web.controller';

function capture() {
  const res = { status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis(), send: vi.fn() };
  return { response: res as unknown as Response, body: (): string => res.send.mock.calls[0]![0], status: res.status };
}
afterEach(() => vi.unstubAllEnvs());

it.each([
  ['sleep','Sleep report','睡眠报告'], ['health','Health record','健康记录'],
  ['workout','Workout','运动记录'], ['week','My week','我的这一周'],
  ['cardiovascular','Cardiovascular health','心血管健康'],
])('titles an active %s page in both languages and keeps private text out of the chat preview', async (kind, english, chinese) => {
  vi.stubEnv('SAY_RING_SHARING_ENABLED','true');
  vi.stubEnv('DEPLOYMENT_SITE','cn');
  const db = { ringShare: { findFirst: vi.fn().mockResolvedValue({
    owner: { nickname: 'QA & Co' }, snapshot: { kind, fields: [], note: 'Good morning!' },
  }) } };
  const controller = new RingWebController(new RingExperienceService(db as unknown as PrismaService));
  for (const [language, category] of [['en-US', english], ['zh-CN', chinese]] as const) {
    const page = capture();
    await controller.page('share', 'app.saydian.cn', language, 'a'.repeat(64), page.response);
    expect(page.body()).toContain('<title>QA &amp; Co · ' + category + ' · Good morning! · Say Ring</title>');
    expect(page.body()).toContain('<meta property="og:title" content="' + category + ' · Say Ring">');
    expect(page.body()).toContain('<meta name="twitter:title" content="' + category + ' · Say Ring">');
    expect(page.body()).toContain('<h1>' + category + '</h1>');
  }
});

it.each([['invite','远程关爱邀请','Care invitation'],['respond','回应好友的分享','Respond to a friend’s share']])(
  'provides a visible and shareable title for %s before JavaScript runs', async (mode,zh,en) => {
    for (const [locale,title] of [['zh-CN',zh],['en-US',en]] as const) {
      const page=capture();
      await new RingWebController({} as RingExperienceService).page(mode, 'app.saydian.cn', locale, undefined, page.response);
      expect(page.body()).toContain('<title>' + title + ' · Say Ring</title>');
      expect(page.body()).toContain('<h1 id="title">' + title + '</h1>');
      expect(page.body()).toContain('property="og:title" content="' + title + ' · Say Ring"');
    }
  });

it('opens the same published product from a text or webpage card and names unavailable products', async () => {
  const shop={ publicGet: vi.fn().mockResolvedValueOnce({displayName:'W8 “Ultra” & Co'}).mockRejectedValueOnce(new NotFoundException()) };
  const controller=new RingProductShareController(shop as unknown as CommerceService);
  const active=capture();
  await controller.page('2ec22b2c-fecd-4138-a885-7b5d8c9a3d22','en-US',active.response);
  expect(active.status).toHaveBeenCalledWith(200);
  expect(shop.publicGet).toHaveBeenCalledWith('/storefront/products/2ec22b2c-fecd-4138-a885-7b5d8c9a3d22');
  expect(active.body()).toContain('<title>W8 “Ultra” &amp; Co · Say Ring</title>');
  expect(active.body()).toContain('property="og:title" content="W8 “Ultra” &amp; Co · Say Ring"');
  expect(active.body()).toContain('href="/global/saidian-mall/#/pages/product/index?id=2ec22b2c-fecd-4138-a885-7b5d8c9a3d22"');
  const missing=capture();
  await controller.page('ac2a0b63-62c2-4431-abf3-3fa3974a2407','zh-CN',missing.response);
  expect(missing.status).toHaveBeenCalledWith(404);
  expect(missing.body()).toContain('<title>商品已下架或不存在 · Say Ring</title>');
  expect(missing.body()).not.toContain('location.replace');
  const malformed=capture();
  await controller.page('missing-id','en',malformed.response);
  expect(malformed.status).toHaveBeenCalledWith(404);
  expect(shop.publicGet).toHaveBeenCalledTimes(2);
});

it('previews a CN catalog item without accepting a redirect, inventing a name or contacting another site', async () => {
  const id = '2ec22b2c-fecd-4138-a885-7b5d8c9a3d22';
  const shop = { publicGet: vi.fn().mockResolvedValueOnce({ name: 'W8 <watch> & "test"' })
    .mockRejectedValueOnce(new NotFoundException()) };
  const controller = new CnProductShareController(shop as unknown as CommerceService);
  const page = capture();
  await controller.page(id, page.response);
  expect(page.status).toHaveBeenCalledWith(200);
  expect(shop.publicGet).toHaveBeenCalledWith('/storefront/products/' + id);
  expect(page.body()).toContain('name="apple-itunes-app" content="app-id=6838541795"');
  expect(page.body()).toContain('<title>W8 &lt;watch&gt; &amp; &quot;test&quot; · 赛电SayDian</title>');
  expect(page.body()).toContain('property="og:title" content="W8 &lt;watch&gt; &amp; &quot;test&quot; · 赛电SayDian"');
  expect(page.body()).toContain('property="og:description"');
  expect(page.body()).toContain('href="/global/saidian-mall/#/pages/product/index?id=' + id + '"');
  expect(page.body()).not.toContain('Say Ring');
  for (const bad of [id, id + '?redirect=https://invalid.example']) {
    const missing = capture();
    await controller.page(bad, missing.response);
    expect(missing.status).toHaveBeenCalledWith(404);
    expect(missing.body()).toContain('商品已下架或不存在 · 赛电SayDian');
    expect(missing.body()).toContain('href="/global/saidian-mall/"');
    expect(missing.body()).not.toMatch(/location.replace|invalid.example/);
  }
  vi.stubEnv('DEPLOYMENT_SITE', 'us');
  await expect(controller.page(id, capture().response)).rejects.toThrow(NotFoundException);
  expect(shop.publicGet).toHaveBeenCalledTimes(2);
});

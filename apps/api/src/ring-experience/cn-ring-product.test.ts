import { afterEach, expect, it, vi } from "vitest";
import { Script } from "node:vm";
import { RingExperienceService } from "./ring-experience.service";
import { RingWebController, CnRingWebController } from "./ring-web.controller";
import { cnRingProduct, ringClientAvailability, ringClientProduct } from "./ring-contract";

afterEach(() => vi.unstubAllEnvs());
function enabled() {
  vi.stubEnv("SAY_RING_SHARING_ENABLED", "true");
  vi.stubEnv("SAY_RING_CARE_ENABLED", "true");
  vi.stubEnv("SAY_RING_FIRMWARE_ENABLED", "true");
}

it("keeps old CN clients closed and leaves Say Ring capabilities compatible", () => {
  enabled();
  expect(ringClientAvailability(undefined, undefined)).toEqual({ sharing:true, care:true, firmware:true });
  expect(ringClientAvailability(cnRingProduct, undefined)).toMatchObject({product:cnRingProduct,sharing:false,care:false,firmware:false,productSharePage:false});
  expect(ringClientAvailability(cnRingProduct, "cn-ring-v1")).toMatchObject({product:cnRingProduct,sharing:true,care:true,firmware:false,productSharePage:true});
  expect(() => ringClientProduct("another-app")).toThrow("产品标识");
  vi.stubEnv("DEPLOYMENT_SITE", "us");
  expect(ringClientAvailability(cnRingProduct, "cn-ring-v1")).toMatchObject({sharing:false,care:false,firmware:false,productSharePage:false});
});

it("does not reuse another product's share token even for the same owner", async () => {
  enabled();
  const db: any = {ringShare:{upsert:vi.fn(async ({create}:any) => ({...create,id:"share"}))}};
  const service=new RingExperienceService(db);
  const input={token:"A".repeat(43),confirmed:true,snapshot:{kind:"sleep",date:"2026-11-27",fields:[{key:"sleepMinutes",value:420}]}};
  await service.createShare("member", input, cnRingProduct);
  expect(db.ringShare.upsert.mock.calls[0][0].create.product).toBe(cnRingProduct);
  db.ringShare.upsert.mockResolvedValue({id:"share",ownerId:"member",product:"say-ring",expiresAt:new Date(Date.now()+60000)});
  await expect(service.createShare("member",input,cnRingProduct)).rejects.toMatchObject({status:409});
});

it("filters share details, titles, invite previews and messages by product", async () => {
  enabled();
  const db:any={
    ringShare:{findFirst:vi.fn(async()=>null), findMany:vi.fn(async()=>[])},
    ringCareInvite:{findFirst:vi.fn(async()=>null),findMany:vi.fn(async()=>[])},
    ringCareMessage:{findMany:vi.fn(async()=>[])},
  };
  const service=new RingExperienceService(db);
  await expect(service.openShare({token:"A".repeat(43)},cnRingProduct)).rejects.toMatchObject({status:404});
  expect(db.ringShare.findFirst.mock.calls[0][0].where.product).toBe(cnRingProduct);
  await service.shares("member",true,undefined,cnRingProduct);
  expect(db.ringShare.findMany.mock.calls[0][0].where).toMatchObject({ownerId:"member",product:cnRingProduct});
  await expect(service.previewInvite({code:"ABCDEFGHJKLMNPQRSTUV"},cnRingProduct)).rejects.toMatchObject({status:404});
  expect(db.ringCareInvite.findFirst.mock.calls[0][0].where.product).toBe(cnRingProduct);
  await service.liveGreetings("member",undefined,cnRingProduct);
  expect(db.ringCareMessage.findMany.mock.calls[0][0].where.product).toBe(cnRingProduct);
});

it.each([
  ["sleep", "睡眠报告"], ["workout", "运动记录"], ["health", "健康记录"],
  ["week", "我的这一周"], ["cardiovascular", "心血管健康"],
])("gives %s a category-only chat preview", async (kind, expected) => {
  enabled();
  const row = { owner: { nickname: "测试昵称" }, snapshot: {
    kind, note: "私有备注", fields: [{ key: "sportName", value: "自定义运动名" }],
  } };
  const db: any = { ringShare: { findFirst: vi.fn().mockResolvedValue(row) } };
  const service = new RingExperienceService(db);
  const titles = await service.sharePageTitles("a".repeat(64), "zh-Hans", cnRingProduct);
  expect(titles?.documentTitle).toContain("私有备注");
  expect(titles?.categoryTitle).toBe(expected);
  expect(db.ringShare.findFirst).toHaveBeenCalledTimes(1);
  db.ringShare.findFirst.mockResolvedValue(null);
  expect(await service.sharePageTitles("a".repeat(64), "zh-Hans", cnRingProduct)).toBeNull();
});

it("stores CN inbox messages without enqueueing disabled system push", async () => {
  const tx:any={
    notification:{upsert:vi.fn(async()=>({id:"notification"}))},
    integrationConfig:{findUnique:vi.fn(async()=>null)},
    outboxEvent:{createMany:vi.fn()},
  };
  const service=new RingExperienceService(tx);
  await (service as any).notify(tx,"ring-care:fixture","member","relation","care",true,cnRingProduct);
  expect(tx.notification.upsert.mock.calls[0][0].create).toMatchObject({eventId:"cn-ring-care:fixture",body:"打开赛电SayDian查看。"});
  expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  tx.integrationConfig.findUnique.mockResolvedValue({state:"CONFIGURED"});
  await (service as any).notify(tx,"ring-share:fixture","member","share","share",true,cnRingProduct);
  expect(tx.outboxEvent.createMany.mock.calls[0][0].data[0].payload.product).toBe(cnRingProduct);
});

it("renders separate CN HTML without a Say Ring download or changing user titles", async () => {
  const ring={sharePageTitles:vi.fn(async()=>({documentTitle:'Synthetic Say Ring <title>',categoryTitle:'睡眠报告'}))};
  const render=async(Controller:any, mode = "share") => {
    let html="";
    const response:any={set:vi.fn().mockReturnThis(),type:vi.fn().mockReturnThis(),send:(body:string)=>{html=body;}};
    await new Controller(ring).page(mode,"app.saydian.cn","en-US","a".repeat(64),response);
    const script=html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)?.[1];
    expect(script).toBeDefined();
    expect(()=>new Script(script!)).not.toThrow();
    return html;
  };
  const cn=await render(CnRingWebController);
  expect(cn).toContain('data-product="saydian-app-cn"');
  expect(cn).toContain('content="app-id=6838541795"');
  expect(cn).toContain('/global/saydian-cn/ring/');
  expect(cn).toContain("cc.saidian.app");
  expect(cn).toContain("<title>Synthetic Say Ring &lt;title&gt;</title>");
  expect(cn).not.toContain('href="https://app.saydian.cn/down2"');
  expect(cn).toContain('id="download" hidden');
  expect(ring.sharePageTitles).toHaveBeenCalledWith("a".repeat(64),"zh-Hans",cnRingProduct);
  expect(cn).toContain('<meta property="og:title" content="赛电SayDian · 睡眠报告">');
  expect(cn).toContain('<h1>睡眠报告</h1>');
  const invite=await render(CnRingWebController, "invite");
  expect(invite).toContain('<title>赛电SayDian · 远程关爱邀请</title>');
  expect(invite).toContain('<meta property="og:title" content="赛电SayDian · 远程关爱邀请">');
  expect(invite).toContain('<h1 id="title">远程关爱邀请</h1>');
  expect(invite).not.toContain('远程爱邀请');
  const respond=await render(CnRingWebController, "respond");
  expect(respond).toContain('<title>赛电SayDian · 回应好友</title>');
  const original=await render(RingWebController);
  expect(original).toContain('content="app-id=6816549943"');
  expect(original).toContain('href="https://app.saydian.cn/down2"');
  expect(original).toContain('data-product="say-ring"');
  vi.stubEnv("DEPLOYMENT_SITE","us");
  await expect(render(CnRingWebController)).rejects.toMatchObject({status:404});
});

it('keeps the crawler title generic and only names a verified inviter in the opened CN page', async () => {
  let html = '';
  const response: any = { set: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis(), send: (body: string) => { html = body; } };
  await new CnRingWebController({} as RingExperienceService).page('invite','app.saydian.cn','en-US',undefined,response);
  expect(html).toContain('<meta name="description" content="打开关爱邀请，选择希望与亲友共享的内容。">');
  expect(html).not.toContain('测试好友');
  const script = new Script(html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)![1]!);
  const code = 'ABCDEFGHJKLMNPQRSTUV';
  const nodes = new Map<string, any>();
  const node = (id: string) => {
    if (!nodes.has(id)) nodes.set(id, { append: vi.fn(), replaceChildren: vi.fn(), addEventListener: vi.fn() });
    return nodes.get(id);
  };
  const doc = { body: {dataset:{ mode:'invite', product:cnRingProduct }}, documentElement: {}, title:'',
    getElementById:node, createElement:node, createTextNode:(text:string) => text };
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok:false, status:503 })
    .mockResolvedValueOnce({ ok:true, json:async()=>({ data:{inviterName:'测试好友',expiresAt:'2099-10-02T08:00:00Z'} }) })
    .mockResolvedValueOnce({ ok:false, status:404 })
    .mockResolvedValueOnce({ ok:true, json:async()=>({ data:{inviterName:'测试好友'} }) });
  const run = async (token: string, userAgent = 'MicroMessenger') => {
    nodes.clear();
    script.runInNewContext({ document:doc, location:{hash:'#'+token,hostname:'app.saydian.cn'},
      navigator:{language:'en',userAgent}, fetch, URL });
    await new Promise(resolve => setImmediate(resolve));
  };
  await run('bad');
  expect(fetch).not.toHaveBeenCalled();
  expect(doc.title).toBe('邀请已失效 · 赛电SayDian');
  await run(code);
  expect(doc.title).toBe('暂时无法打开邀请 · 赛电SayDian');
  expect(node('code').textContent).toBeUndefined();
  node('button').addEventListener.mock.calls[0][1]();
  await new Promise(resolve => setImmediate(resolve));
  expect(fetch.mock.calls[1]![0]).toBe('/global/api/saydian-app/v2/ring/care/invitations/preview?product=saydian-app-cn');
  expect(doc.title).toBe('测试好友邀请你加入远程关爱 · 赛电SayDian');
  expect(node('title').textContent).toBe('测试好友邀请你加入远程关爱');
  expect(node('note').textContent).toContain('有效期至');
  expect(node('code').textContent.replaceAll(' ','')).toBe(code);
  expect(node('open').href).toBe('https://app.saydian.cn/global/saydian-cn/ring/invite#' + code);
  expect(node('open-help').textContent).toContain('微信');
  await run(code);
  expect(doc.title).toBe('邀请已失效 · 赛电SayDian');
  expect(node('open').href).toBeUndefined();
  expect(node('code').textContent).toBeUndefined();
  await run(code, 'iPhone MicroMessenger');
  expect(doc.title).toBe('测试好友邀请你加入远程关爱 · 赛电SayDian');
  expect(node('day').textContent).toContain('复制邀请码');
  expect(node('code').textContent.replaceAll(' ','')).toBe(code);
  expect(node('open').href).toBeUndefined();
  expect(node('open-help').textContent).toContain('微信中无法复制');
  expect(node('open-help').hidden).toBe(false);
});

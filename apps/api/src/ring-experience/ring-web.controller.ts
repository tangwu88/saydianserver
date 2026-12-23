import { Controller, Get, Headers, NotFoundException, Param, Query, Res } from "@nestjs/common";
import { cnIosStore } from "@saydian/app-contracts";
import { randomBytes } from "node:crypto";
import type { Response } from "express";
import { RawResponse } from "../common/raw-response.decorator";
import { RingExperienceService } from "./ring-experience.service";
import { cnRingProduct, ringProduct, type RingProduct } from "./ring-contract";
import { shareClient, shareLayout, shareStyles } from "./ring-share-web";
import { escapeShareHtml, shareLanguage } from "./ring-share-presentation";

const css = `
  :root { color-scheme: light; color:#142d2c; background:#eef4f1; font-family:system-ui,sans-serif }
  * { box-sizing:border-box } body { margin:0; padding:clamp(1rem,5vw,3rem) }
  main { width:min(100%,36rem); margin:auto; padding:clamp(1.2rem,5vw,2.7rem); border-radius:1.5rem; background:#fff }
  h1 { font-size:clamp(1.8rem,6vw,2.8rem); margin:.25em 0 .45em; letter-spacing:-.025em }
  p, dd, dt { overflow-wrap:anywhere; line-height:1.55 } #day { color:#47615a }
  dl { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr)); gap:.7rem }
  dl div { background:#f1f6f3; border-radius:.85rem; padding:.85rem }
  dt { font-size:.9rem; color:#425e54 } dd { font-size:1.22rem; font-weight:650; margin:0 }
  footer { border-top:1px solid #dce8e2; margin-top:1.4rem; padding-top:1.2rem; display:flex; flex-wrap:wrap; gap:.9rem }
  button, footer a { font:inherit; color:#153e32; background:#e5f2e9; border:1px solid #cae4d5; padding:.65rem .9rem; border-radius:.7rem; min-height:44px; cursor:pointer }
  footer a { background:#155b42; color:#fff; text-decoration:none } button:disabled { opacity:.65; cursor:default }
  #actions { display:flex; gap:.55rem; flex-wrap:wrap; align-items:center } #code { font-family:monospace; letter-spacing:.08em }
  header { color:#245c48; font-weight:700 } [hidden] { display:none !important }
  :focus-visible { outline:3px solid #257758; outline-offset:3px }
`;

const cnLinkStyles = `
  h1 { overflow-wrap:anywhere; text-wrap:balance }
  body { color:#242a34; background:#f7f7f5; padding:clamp(14px,4vw,2rem) }
  main { border:1px solid #e8ebf0; border-radius:1.35rem; padding:clamp(1rem,5.6vw,2rem) }
  header { color:#285c68; margin-bottom:1.25rem }
  h1 { font-size:clamp(1.45rem,6vw,2.1rem); line-height:1.4; margin-bottom:.7em }
  #note, #day { color:#475165; font-size:.96rem; margin:1rem 0 }
  #code:not(:empty) {
    color:#30364f; background:#f1f3fb; border-radius:12px; text-align:center; padding:1rem .35rem;
    font:600 clamp(.9rem,4.5vw,1.2rem)/1.5 ui-monospace,monospace;
    letter-spacing:.015em; user-select:all; -webkit-user-select:all; text-wrap:balance
  }
  #actions button, footer a { width:100%; text-align:center; border-radius:12px; font-weight:600 }
  #actions button { color:#285c68; background:#e8f1f1; border:none }
  footer { border:none; padding:0; margin-top:.75rem }
  footer a { background:#285c68; border-color:#285c68 }
  #open-help { color:#586177; margin-bottom:0; font-size:.875rem }
  p:empty, dl:empty { display:none }
`;

const client = String.raw`
  const browserLocale = (navigator.language || 'en').toLowerCase();
  const en = document.body.dataset.product !== 'saydian-app-cn' && (!/^zh(?:-|$)/.test(browserLocale) || /(?:^|-)(hant|tw|hk|mo)(?:-|$)/.test(browserLocale));
  document.documentElement.lang = en ? 'en' : 'zh-Hans';
  const label = (zh, english) => en ? english : zh;
  const el = (id) => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const mode = document.body.dataset.mode;
  const token = location.hash.slice(1);
  const base = '/global/api/saydian-app/v2/ring/';
  const cnProduct = document.body.dataset.product === 'saydian-app-cn';
  const pages = cnProduct ? '/global/saydian-cn/ring/' : '/global/say-ring/';
  const h5Origin = 'https://app.saydian.cn';
  const launchOrigin = document.body.dataset.launchOrigin;
  async function post(path, body) {
    const response = await fetch(base + path + (cnProduct ? '?product=saydian-app-cn' : ''), {
      method:'POST', cache:'no-store', credentials:'omit',
      headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body)
    });
    if (!response.ok) { const e = new Error(); e.status = response.status; throw e; }
    return (await response.json()).data;
  }
  function button(title, action, mark) {
    const item = document.createElement('button');
    item.type = 'button';
    if (mark) {
      const icon = document.createElement('span');
      icon.className = 'reaction-mark';
      icon.setAttribute('aria-hidden','true');
      icon.textContent = mark;
      item.append(icon);
    }
    item.append(document.createTextNode(title));
    item.addEventListener('click', () => action(item));
    el('actions').append(item);
    return item;
  }
  const unavailable = () => text('status', label('链接已失效或暂不可读。', 'This link has expired or is unavailable.'));
  const temporary = () => text('status', label('暂未成功，请重试。', 'Please try again.'));
  function footer() {
    el('footer').hidden = false;
    text('download',label('下载 Say Ring','Get Say Ring'));
  }
  function openApp(route, title) {
    const direct = new URL(pages + route + '#' + token, h5Origin);
    const link = el('open');
    if (/Android/i.test(navigator.userAgent) && (cnProduct || /Chrome\//i.test(navigator.userAgent))) {
      // A user-initiated, package-scoped Android intent with an HTTPS fallback.
      link.href = 'intent://' + direct.host + direct.pathname + direct.hash +
        '#Intent;scheme=https;package=' + (cnProduct ? 'cc.saidian.app' : 'cn.saydian.ring') + ';S.browser_fallback_url=' +
        encodeURIComponent(direct.href) + ';end';
      if (cnProduct) {
        el('open-help').hidden = false;
        text('open-help', '如未打开，请在浏览器中打开本链接后重试，并确认已安装最新版本赛电SayDian。');
      }
    } else if (launchOrigin) {
      link.href = new URL(pages + route + '#' + token, launchOrigin).href;
    } else {
      link.href = direct.href;
      el('open-help').hidden = false;
      text('open-help', label('若 App 未打开，可长按链接选择在 Say Ring 打开。','If it stays in the browser, touch and hold the link to open it in Say Ring.'));
    }
    link.hidden = false;
    link.textContent = title;
    if (/MicroMessenger/i.test(navigator.userAgent)) {
      el('open-help').hidden = false;
      text('open-help', cnProduct ? (route === 'invite'
        ? '微信中如未打开 App，请点右上角，选择在浏览器中打开。'
        : '微信中如未打开 App，可点右上角选择在浏览器打开。') : label(
        '如未打开 Say Ring，请点微信右上角选择在浏览器中打开。',
        'If Say Ring does not open, use the WeChat menu to open this link in your browser.'));
    }
  }
  function invitationError(expired) {
    if (!cnProduct) { unavailable(); return; }
    const heading = expired ? '邀请已失效' : '暂时无法打开邀请';
    text('title',heading);
    document.title = heading + ' · 赛电SayDian';
    text('status',expired ? '请让亲友重新发送邀请链接。' : '请检查网络，稍后重试。');
    if (!expired) button('重新加载', () => void invite());
  }
  async function invite() {
    if (cnProduct) {
      el('actions').replaceChildren();
      text('status','');
      document.title = '赛电SayDian · 远程关爱邀请';
    }
    text('title',label('远程关爱邀请','Care invitation'));
    if (!/^[A-HJ-NP-Z2-9]{20}$/.test(token)) { invitationError(true); return; }
    let inviter = '';
    try {
      const result = await post('care/invitations/preview', {code:token});
      inviter = typeof result.inviterName === 'string' ? result.inviterName.trim() : '';
      if (inviter) {
        const title = label(inviter + '邀请你加入远程关爱', 'Care invitation from ' + inviter);
        text('title', title);
        document.title = title + ' · Say Ring';
      }
      if (cnProduct) {
        const expires = new Date(result.expiresAt);
        const expiry = result.expiresAt && Number.isFinite(expires.getTime())
          ? '，有效期至' + expires.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}) : '';
        text('note','邀请仅可使用一次' + expiry + '。接受时由你选择共享哪些记录，也可以只互相问候。');
      } else {
        text('note',label('在 App 接受邀请，可自行选择要分享的健康指标。','Accept in Say Ring and choose which health metrics to share.'));
      }
    } catch (error) { invitationError(error.status === 404 || error.status === 410); return; }
    const code = token.match(/.{1,5}/g).join(' ');
    text('code',code);
    const copyOnly = cnProduct && /iPhone|iPad|iPod/i.test(navigator.userAgent);
    text('day',copyOnly ? '复制邀请码，在赛电SayDian 的「远程关爱 → 邀请亲友」中粘贴。' :
      cnProduct ? '在赛电SayDian 的「远程关爱 → 邀请亲友」中粘贴链接或邀请码。' : label('安装后可再次点击原消息，或输入下方邀请码。','After installing, tap the original message again or enter the invitation code below.'));
    button(label('复制邀请码','Copy invitation code'), async () => {
      try { await navigator.clipboard.writeText(token); text('status',label('已复制。','Copied.')); }
      catch (_) { text('status',label('请选中并复制上方邀请码。','Select and copy the code above.')); }
    });
    // The published CN 1105 build cannot open an associated domain. A same-page
    // link in WeChat would reload this invitation without transferring the code.
    if (copyOnly) {
      el('open-help').hidden = false;
      text('open-help', '请使用支持关爱邀请的版本。' + (/MicroMessenger/i.test(navigator.userAgent)
        ? '微信中无法复制时，可长按上方邀请码。' : '无法复制时，可长按上方邀请码。'));
      return;
    }
    if (location.hostname !== 'links.saydian.cn') {
      openApp('invite', label('打开 Say Ring','Open Say Ring'));
    }
    footer();
  }
  function memberResponse() {
    text('title',label('在 Say Ring 回应好友','Respond in Say Ring'));
    text('note',label('请从原消息打开，或回到分享页直接回应。','Open from the original message, or return to the report to respond in the browser.'));
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
      const open = el('open');
      open.href = h5Origin + pages + 'share#' + token;
      open.hidden = false;
      open.textContent = label('返回分享页','Back to shared report');
    }
    footer();
  }
`;

const shareEntry = `${shareClient}
  text('retry-share',label('再试一次','Try again'));
  el('retry-share').addEventListener('click',() => void viewShare());
  void viewShare();
`;

const otherEntry = `
  if (mode === 'invite') void invite();
  else memberResponse();
`;

function html(mode: string, nonce: string, launchOrigin: string, language: 'zh-Hans' | 'en',
  titles: { documentTitle: string; categoryTitle: string } | null, product: RingProduct) {
  const cn = product === cnRingProduct;
  const brand = cn ? cnIosStore.name : "Say Ring";
  // Only transform static first-party templates, never user titles, notes or records.
  const branded = (source: string) => cn ? source.replaceAll("Say Ring", brand)
    .replaceAll('<a id="download" href="https://app.saydian.cn/down2">下载 ' + brand + '</a>', '<span id="download" hidden></span>') : source;
  const sharing = mode === "share";
  const zh = language === 'zh-Hans';
  const heading = mode === 'invite' ? (zh ? '远程关爱邀请' : 'Care invitation')
    : mode === 'respond' ? (cn ? '回应好友' : zh ? '回应好友的分享' : 'Respond to a friend’s share')
    : titles?.categoryTitle ?? (cn ? '分享记录' : zh ? '好友分享的报告' : 'Shared report');
  const previewTitle = cn ? brand + ' · ' + heading : heading + ' · ' + brand;
  const description = mode === 'invite' ? (zh ? '打开关爱邀请，选择希望与亲友共享的内容。' : 'Open the invitation and choose what you share.')
    : mode === 'respond' ? (zh ? '打开分享页，回应好友。' : 'Open the report to respond to your friend.')
    : (zh ? '打开查看好友分享的记录。' : 'Open the record your friend shared.');
  return `<!DOCTYPE html>
<html lang="${language}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="apple-itunes-app" content="app-id=${cn ? cnIosStore.appleId : "6816549943"}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${brand}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${escapeShareHtml(previewTitle)}">
<meta property="og:title" content="${escapeShareHtml(previewTitle)}">
<meta property="og:description" content="${escapeShareHtml(description)}">
${cn ? `<meta name="description" content="${escapeShareHtml(description)}"><meta name="twitter:description" content="${escapeShareHtml(description)}">` : ""}
<title>${escapeShareHtml(titles?.documentTitle ?? previewTitle)}</title><style nonce="${nonce}">${css}${sharing ? shareStyles : ""}${cn && !sharing ? cnLinkStyles : ""}</style>
</head><body data-mode="${mode}" data-launch-origin="${launchOrigin}" data-product="${product}">${sharing ? branded(shareLayout(escapeShareHtml(heading))) : branded(`<main>
<header>Say Ring</header><h1 id="title">${escapeShareHtml(heading)}</h1>
<p id="day"></p><p id="code"></p><p id="note"></p>
<dl id="fields"></dl><div id="actions"></div><p id="status" role="status"></p>
<footer id="footer" hidden><a id="open" hidden></a><a id="download" href="https://app.saydian.cn/down2">下载 Say Ring</a></footer>
<p id="open-help" hidden></p>
<noscript>请在浏览器中启用 JavaScript。 Enable JavaScript to view this page.</noscript>
</main>`)}
<script nonce="${nonce}">${branded(client)}${branded(sharing ? shareEntry : otherEntry)}</script></body></html>`;
}

async function renderPage(ring: RingExperienceService, mode: string, host: string | undefined,
  language: string | undefined, reference: unknown, response: Response, product: RingProduct) {
    if (product === cnRingProduct && process.env.DEPLOYMENT_SITE === "us") throw new NotFoundException();
    if (!["share", "invite", "respond"].includes(mode)) throw new NotFoundException();
    const locale = product === cnRingProduct ? 'zh-Hans' : shareLanguage(language);
    const titles = mode === "share" ? await ring.sharePageTitles(reference, locale, product) : null;
    const nonce = randomBytes(18).toString("base64");
    const launchOrigin = product === ringProduct && process.env.DEPLOYMENT_SITE !== "us" &&
      process.env.SAY_RING_APP_LINK_HOST_ENABLED === "true" &&
      host === "app.saydian.cn" ? "https://links.saydian.cn" : "";
    response.set({
      "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex,nofollow,noarchive",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    }).type("html").send(html(mode, nonce, launchOrigin, locale, titles, product));
}

@Controller("global/say-ring")
@RawResponse()
export class RingWebController {
  constructor(private readonly ring: RingExperienceService) {}
  @Get(":mode")
  page(@Param("mode") mode: string, @Headers("host") host: string | undefined,
    @Headers("accept-language") language: string | undefined, @Query("title") reference: unknown,
    @Res() response: Response) {
    return renderPage(this.ring, mode, host, language, reference, response, ringProduct);
  }
}

@Controller("global/saydian-cn/ring")
@RawResponse()
export class CnRingWebController {
  constructor(private readonly ring: RingExperienceService) {}
  @Get(":mode")
  page(@Param("mode") mode: string, @Headers("host") host: string | undefined,
    @Headers("accept-language") language: string | undefined, @Query("title") reference: unknown,
    @Res() response: Response) {
    return renderPage(this.ring, mode, host, language, reference, response, cnRingProduct);
  }
}

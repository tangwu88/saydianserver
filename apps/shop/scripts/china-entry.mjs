import { readFile, writeFile } from "node:fs/promises";

const directory = new URL("../dist/build/h5/", import.meta.url);
const original = await readFile(new URL("index.html", directory), "utf8");
const base = "https://app.saydian.cn/global/saidian-mall/";
const description =
  "在赛电官方商城选购健康手表、智能戒指和配件，查看各型号在售规格、价格和供货状态。";
const title = "赛电官方商城 | 健康手表、智能戒指与配件";
const head = `<title>${title}</title><meta name="description" content="${description}"><link rel="icon" href="/global/saidian-mall/static/saidian-brand-mark.png"><link rel="canonical" href="${base}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${base}"><meta property="og:locale" content="zh_CN"><meta property="og:image" content="${base}static/saidian-brand-logo.png">`;
const welcome = `<main id="catalog-welcome" style="max-width:68rem;margin:auto;padding:2rem 1.25rem;font-family:system-ui,sans-serif;color:#162b24"><h1>赛电官方商城</h1><p>${description}</p><nav aria-label="选购与服务"><a href="/global/saidian-mall/catalog/">浏览商品目录</a> · <a href="https://www.saydian.cn/compare/">对比型号</a> · <a href="https://www.saydian.cn/support/">官方服务支持</a></nav></main>`;
if (
  !original.includes("<title>赛电商城</title>") ||
  !original.includes("</body>")
)
  throw new Error("商城入口模板已变更");
await writeFile(
  new URL("index-cn.html", directory),
  original
    .replace("<title>赛电商城</title>", head)
    .replace("</body>", welcome + "</body>"),
);

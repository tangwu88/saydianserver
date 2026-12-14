# 礼品兑换库存约束与 SKU 启停（2026-12-14）

## 原因与范围

用户反馈商品库存为 0 仍可用兑换卡兑换，库存出现 -1（待补货），并要求商品编辑支持每个 SKU 独立禁用。

定位到 `giftAvailability` 原先明确将全部 ERP SKU 视为可兑换，库存不足只把预计发货时间从 2 天改为 7 天；兑换事务随后按正常流程扣库存。因此这是旧的 ERP 待补货兑换策略。本轮取消新的缺货兑换，不修复或删除既有负库存、订单、核销记录，不调整普通已支付订单的库存结算规则。

## 实现

- `apps/api/src/gifts/gift-policy.ts`：ERP 与本地礼品 SKU 均要求库存大于 0。复用已有兑换事务中的 SKU 行锁和重新报价检查，防止预览后缺货仍兑换；原有 SKU 启用检查保留。拒绝时不核销卡、不生成订单。
- `apps/api/src/admin/admin.service.ts`：ERP 商品 `skuDetails` 和 SKU 快速编辑接受可选严格布尔型 `enabled`，复用归属和 `updatedAt` 乐观锁；旧请求不提交启用字段时保持原状态。复用现有字段，无数据库迁移。
- `apps/admin-web/src/views/ResourceView.vue`：商品编辑的启用开关同时覆盖 ERP 与本地 SKU。ERP 请求仅携带变更的开关，不提交未修改 SKU 或价格库存。
- `apps/admin-web/src/components/ProductSkuQuickEditor.vue`：业务详情中的“快速修改”也可逐 SKU 启停，保存后生效；未修改状态不提交该字段。
- `apps/worker/src/commerce-job-worker.ts`、`apps/api/src/admin/jushuitan-product-import.ts`：新 SKU 从 ERP 初始化状态；已有 SKU 在本后台禁用后不会被商品同步或再次导入重新开启；ERP 禁用仍向本地传播，ERP 已移除规格仍按原规则关闭。价格、规格、图片和库存继续沿用原同步行为。
- 对应后台 API、真实 SFC 状态逻辑、ERP 同步和礼品策略测试已扩展；`gift-database.test.ts` 替换旧的 ERP 缺货预售测试，覆盖库存 0 / -3 拒绝、最后一件 ERP 库存并发和预览后关闭 SKU。原 LOCAL 库存及历史核销幂等测试保留。
- `tools/api-notes.mjs` 与三个生成的接口目录同步更新字段及库存约束。

## 工作区与检查

- 读取 AGENTS.md、`docs/handoff.md` 与 2026-12-13 两份实施记录，执行 status、remote 和 fetch。原目录 `E:\saydian h5` 有其他未提交工作，未覆盖；本轮使用独立分支 `codex/gift-stock-sku-toggle-20261214`、目录 `E:\saydian-gift-stock-sku-toggle-20261214`。
- 起始与检查完成后再次 fetch 的 `HEAD` / `origin/main` 均为 `4a615054fa0c51a483c9d37faf30c8591273b155`。使用当前本机回环代理逐次联网，未改持久 Git 配置。
- `pnpm install --frozen-lockfile`、`pnpm db:generate` 完成；在 Prisma 生成后执行检查。
- `pnpm api:docs`、`pnpm api:docs:check`、`pnpm contracts:client:check` 通过。
- 按顺序执行 `pnpm tools:test`（含部署脚本与 H5 流程/契约检查）、`pnpm typecheck`、`pnpm test`、`pnpm build` 及 `git diff --check`，全部通过。全量测试有 3027 项通过，153 项需要独立数据库的测试按既有开关跳过；其中 API 1839 项、后台 367 项、Worker 210 项通过。构建仅有既有包体积和 Sass 弃用提示。
- 合成浏览器验收使用真实 `ProductSkuQuickEditor.vue`、本机 Vite、Edge 和拦截的合成 API：两行 ERP SKU 同时关闭/开启、保存请求与回显正确，原价格和库存不变，无页面脚本错误；没有访问生产接口。截图和回执位于 ignored 的 `artifacts/sku-toggle-*.png`、`artifacts/sku-browser-receipt.json`。
- 初次辅助编辑因 PowerShell 引号和 Python 默认 GBK 解码失败，改为显式 UTF-8 文件编辑并核对差异；合成浏览器夹具改用 render 函数和可见开关容器点击后通过。未更改生产配置或弱化检查。
- `tools/Publish-Change.ps1` 强制要求 main 并直接推送自动部署；本轮是独立功能分支，采用同等检查和显式文件列表提交，不调用该脚本触发上线。

## 独立验收状态（提交源码时）

本机没有可用 PostgreSQL 或 Docker。新增真实数据库并发测试须在 PR CI 的隔离 PostgreSQL 中通过，不能把本地跳过写成已通过。本轮未授权生产发布，未调整现网商品、SKU、库存或旧订单。云端验收结果另记，不将推送或本地构建视为已部署。

- 复核时补充 ERP 禁用单向传播测试，随后重新运行文档检查、typecheck、全量 test 和 build。草稿 PR： https://github.com/tangwu88/saydianserver/pull/82 （不触发生产部署）。

## 中国站发布结果

用户随后明确要求“上线”，并在镜像传输等待后要求继续。PR #82 的完整 CI `49195604041` 成功后，以 `[deploy cn only]` 合入主线 `6f8dfc5036489059a06f69456a38440b1dc8a952`。主线与已验证 PR 的源码树一致，没有新增迁移。

- 主线 CI `49206357082` 的 verify 作业成功，包含隔离 PostgreSQL 兑换事务与三个实际运行镜像检查；美国站发布跳过。增量包实测 217,401,363 字节，超过 8 MiB 上限，因此回退到原摘要拉取，原自动部署最终取消，不能将该次自动部署记作成功。
- 备用导出 `49208483216` 成功，原始制品 `16715696308` 为 373,171,520 字节，ZIP SHA-256 为 `7b79c826a6aee7afe9672f85ed4b0004eb97893dcf174a1fb8327f33bf730a91`。备用导入 `49209400944` 成功，服务器确认三个原始镜像导入并核验完成，未重启应用。
- 使用同一 SHA、`first_cutover=false`、`offline_images=true` 调用生产发布。最终 [Deploy production 49239814460](https://github.com/tangwu88/saydianserver/actions/runs/49239814460) 的 resolve/deploy 均成功；三个运行镜像均在本地核验通过，服务器发布用时 78 秒，数据库返回无待执行迁移。
- 本地 `artifacts/verify-stock-production.ps1` 验收通过：`/health/ready` 与 `/global/health/ready` 均为 ready、database ok、revision `6f8dfc5036489059a06f69456a38440b1dc8a952`；后台首页、商品管理、下载页和商城首页均返回 200。
- 实际发布的 `/admin/assets/index-3OyJXMRc.js` 返回 200，包含 SKU 启用列及“禁用后不可购买或兑换”说明。没有改写生产商品、库存、兑换卡或订单来做测试。生产真实卡片操作留给正常业务使用。
- 公开回执、导入和发布日志保存在 ignored 的 `artifacts/gift-stock-production-receipt.json`、`gift-stock-import-actions.log`、`gift-stock-deploy-final.log`。曾准备私有 SSH 登录辅助窗口，但最终备用流程自行完成，不再需要该登录。
- 本次仅补记部署证据到功能分支日志，不向 main 再次提交源码或触发重复发布。文档检查使用 `git diff --check`。

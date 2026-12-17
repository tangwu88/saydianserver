# 2026-12-17 · Say Ring 自有网页和商城访问样式

## 原因与范围

本次配合 Say Ring 移动端改版，保留其他产品与普通商城的视觉和业务路径。开始前从干净的 main 快进到 `6f8dfc5036489059a06f69456a38440b1dc8a952`，原为 `4a615054fa0c51a483c9d37faf30c8591273b155`。工作分支为 `codex/say-ring-experience-20261217`。没有变更数据库、价格算法、登录凭据、支付签名与回调地址，也没有执行生产写入。

- `apps/api/src/ring-experience/ring-web.controller.ts`、`ring-share-web.ts`、`ring-share-pages.test.ts` 调整分享者、日期、留言、结果、邀请与回应的层次，增强回复进度、结果和失效提示。产品选择仍由原产品路由决定，保留原链接和国内版模板。标题转义、快照、到期和权限按原契约。法律页 `apps/api/src/content/say-ring-legal-page.ts` 只改阅读样式。下载页 `apps/download-web/src/main.ts`、`styles.css` 仅针对 ring，移动端将设备适用的下载入口放在二维码之前。
- `apps/api/src/commerce/ring-product-share.controller.ts` 在原入口指向的商城地址上携带 `?source=say-ring`。正常商品进入对应详情，失效商品保留可见标题和商城入口。脚本、样式各受同次生成的 CSP nonce 限制。
- `apps/shop/src/ring-appearance.ts`、`ring-appearance.scss`、`main.ts` 依据原路径、唯一来源参数和 19 条允许的商城路由给根元素加可移除的样式标识。首次进入、路由切换、前进后退和页面恢复重新判断。无来源、重复来源、无效路由或独立入口使用原样式。标记只影响显示，不代表账号、会员资格或权限。无账号级外观偏好。
- `apps/shop/src/pages/{product,checkout,order-detail}/index.vue` 处理商品轮播、商品与推荐链接、结算方式、原订单返回。钱包回跳仅在同标签页、15 分钟内、来源可验证且账号会话与订单匹配时恢复外观，不能确认时保留普通商城。微信登录的 `components/GlobalLogin.vue`、`global-auth-model.ts` 和 `global-oauth.ts` 在原有一次性授权上下文中保留访问来源，匹配回跳再恢复，保留原校验和取消分支。
- 回归覆盖 `apps/shop/tests/{ring-appearance,global-h5,order-after-sale-flow,product-navigation}.test.mjs`、`tools/h5-realm-fixture.mjs`、`tools/h5-{checkout-recovery,cross-tab}.test.mjs`。隔离测试环境载入真实外观模块。

## 执行与结果

1. 首次商城检查中 38 个用例因测试用的隔离运行环境未装载新依赖失败。更新环境和导入，保留订单与授权断言。第二轮商城 225 项通过，补充来源和返回测试后最终为 228 项。
2. 首轮根测试受宿主 Node 的 Rollup 二进制加载限制。切至本机可用 Node 24.24.0。初次 tools:test 的 PowerShell 缺少 Resolve-Path，在独立临时目录提供对应运行时模块声明，未更换系统配置或跳过断言。
3. 依次运行 `pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm tools:test`、`pnpm api:docs:check`、`pnpm contracts:client:check`、`node tools/build-global-h5.mjs`、`pnpm -C apps/shop build:mp-weixin`，最后一轮均通过。部署和工具 shell 脚本用 `bash -n` 检查，`git diff --check` 通过。
4. 根测试合计 3,032 项通过。API 1,839 项通过、143 项跳过，worker 210 项通过、10 项跳过。其余包含商城 228、下载 48、管理端 367、会员网页 86、迁移 11、商务域 33、健康域 58、contracts 152。工具三组各通过 62、62、38 项。接口目录 697 条，客户端检查 76 个使用点无缺失，仅验证路由存在。
5. 本地浏览器回放初版对照选用相同圆角、误选普通 button 和预期游客直达购物车，分别改成验证价格区实际样式、uni-button 与来宾先登录。最终 390 × 844 的 Chrome 和 WebKit 均通过。使用编译后控制器和商城产物，拦截全部请求，只供给合成样本。打开报告后模拟首次提交 503，重试后成功。刷新返回 410，正文和回应均隐藏。并行打开同一商品普通链接和 Say Ring 中转链接，核对样式不同和来源标记、刷新、游客登录页、普通直达及后退。最后一次构建后两种浏览器再次通过。构建物与本地截图未入库。

## 仍需验证

实际微信授权及取消、扫码海报、原生支付与无来源回跳、物流与售后、实际加载速度、WhatsApp 分享、通知送达和小程序真机均未在本轮验证。生产站点、其他渠道和真实订单未操作。后续上线应同时验证带标记和无标记的同一商品、不同账号的订单状态和价格不变。仅当普通入口不受影响时再放量。单独回退本次展示改动即可，无需数据迁移。

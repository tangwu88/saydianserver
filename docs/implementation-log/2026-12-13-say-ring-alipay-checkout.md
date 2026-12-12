# Say Ring 1372 商城支付宝付款排查

2026-12-13，上海时间。在干净的服务端 main 快进到 `401ce0749ea9900c3f086bea4a571d0fa2a5332d`。已读取 AGENTS、交接说明和中国站发布记录。Say Ring 测试基线为 `f4cf67f59dc40022bad6abb567a7eeead72703fa`。

## 现场证据

- 02:30 左右两笔实物订单产生了 `ALIPAY_APP` 支付请求，商城仍在待付款状态。以只读事务检查签名元数据，两笔请求的 timestamp 均按容器 UTC 时间签发，与北京时间差 8 小时。
- 对其中一笔以 UTC 和北京时间分别执行支付宝原渠道只读查单。支付宝的已验签响应均为 `40006 / isv.self-invoke-forbidden`。当前 App 支付宝应用按自用方式调用被拒，单独调整时区不足以恢复该渠道。
- 后台 App 支付宝为已启用、待验证。H5 支付宝有历史成功流水，公开接口确认中国大陆、人民币下单及网页支付宝可用。未看到足以确认两笔 App 请求在渠道侧均未支付的回执，保留原付款关联。
- 网页渠道只读查单首次遇到云终端心跳超时。未创建生产订单、发起扣款、关单或改写支付流水。

## 修改

- `payment-provider.service.ts` 使用北京时间生成支付宝签名时间，App 签名串按官方 SDK 的组件编码方式输出。签名前核对现用 AppID 与原付款绑定。
- `billing.service.ts` 为显式重试的待付款支付宝订单刷新签名，沿用订单、付款单号、渠道、金额与凭证归属。仍检查账号、订单状态、渠道环境及维护状态。渠道归属仍由原付款记录决定。
- `commerce-capabilities.service.ts` 与 `integration-settings.ts` 接入「接收 App 新付款」。该选项关闭时，App 支付宝停止接受新付款请求，1372 的待付款订单可在渠道允许时继续到 H5。历史查单、验签及退款继续使用原 App 支付宝配置。旧配置缺少该字段时沿用原设置。
- 回归覆盖 UTC 跨午夜签名、中文和保留字符、签名校验、原单重试、账号隔离、状态变化及关闭原生 App 付款后 H5 仍可用。复用已有的单笔订单渠道隔离测试。

## 本地验证

- 初次用 ChatGPT 内置 Node 运行支付用例时，Rollup 原生扩展因 macOS 签名不匹配无法加载。改用经过 SHA-256 校验的官方 Node 24.24.0。
- `TZ=UTC ./node_modules/.bin/vitest run src/billing/payment-provider-global.test.ts src/commerce/commerce-capabilities-global.test.ts src/billing/{admin-payment-close,billing-app-callback,billing-safety}.test.ts --maxWorkers=2` 通过 91 项。后台配置定向首轮 47 项通过、1 项因原凭证提示文案改变失败，恢复提示后全量通过。
- `pnpm typecheck`、`pnpm build`、`pnpm api:docs:check` 和 `pnpm contracts:client:check` 通过。全量 `pnpm test` 首轮 13 个安装包上传用例因系统临时目录别名触发路径校验失败，使用本轮独立的规范绝对临时目录重跑通过。API 1837 项通过、143 项需要额外环境的测试跳过。其他工作区测试通过。
- Say Ring 1372 使用 `flutter test --no-pub --reporter expanded --concurrency=3 test/mobile_shop_checkout_test.dart test/global_shop_payment_test.dart test/global_shop_flow_test.dart`，50 项通过。涵盖 iOS、Android 从两种下单入口保持同一订单、网页回跳读状态、活跃原生付款时禁止发起第二渠道。
- `pnpm tools:test` 首轮缺少 PowerShell，Git 工作流夹具无法启动。用已有 PowerShell 7.5.4 重跑，工具检查、网页流程和接口契约分别通过 62、62、38 项。HTTPS 推送预检缺少凭证，使用仓库 GitHub 连接器校验提交树与父提交。

## 发布核对

本次部署目标为中国站。上线后核对双 readiness、App 与 H5 渠道配置和新付款开关。已发起 App 支付的原订单需先由原渠道确认状态。实际付款和真机支付回跳待验。

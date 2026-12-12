# Say Ring 心血管 AI 说明语言修复

## 触发条件

12 月 12 日，中国站 `/global/health/ready` 返回 `67ec9ac88dcc92551370e6a5d0991dc52817d0ad`。同站 `health_ai_analysis` 简体中文文档返回 200，版本 `cn-health-ai-qwen-2026-10-18-v1` 已审核且已发布。英文和繁体中文请求均返回 404。

旧版 Say Ring 已随请求发送 `Accept-Language`。旧版服务根据账号保存的语言定位当前说明。账号保存英语、手机界面用简体中文且站点仅发布简体说明时，接口返回空的说明引用，App 因此显示「数据使用说明暂不可用，请刷新后重试」。该提示出现在发起模型任务和扣减次数之前。截图所用账号的语言仍待真机核对。

## 修改

- `apps/api/src/reports/health-reports.controller.ts` 和 `health-reports.service.ts` 为档案读取及授权写入接收现有的 `Accept-Language`。请求语言优先，缺少对应已审文档时依次使用账号语言和英文。调用方明确提供 `locale` 时，沿用该语言及英文回退。记录采用的说明版本、语言和同意时间。
- `packages/health-domain/src/analysis-notice.ts` 集中判断说明是否已发布、已审核且仍有效。授权记录含语言时，只校验该语言的当前版本。历史授权沿用账号语言及英文回退。心血管和通用报告的资格、提交、重试及 Worker 校验共用此规则。
- 提取 `packages/contracts/src/global-locale.ts` 复用现有语言归一化。Say Ring 睡眠报告仍走各自的产品授权和提供商校验。后台接口兼容已安装的 Say Ring，数据表无需迁移。

## 验证

- `pnpm db:generate`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm tools:test`、`pnpm api:docs:check`、`pnpm contracts:client:check` 和 `git diff --check` 均通过。常规测试通过 3,009 项，工具脚本通过 160 项，发布包和镜像分层脚本通过 6 项。
- `pnpm test:health-screen:database` 在独立 PostgreSQL 运行 API 34 项及 Worker 9 项。英文测试账号带简体中文请求可读取中文说明，同意后心血管任务入队且只扣一次。旧版本拒绝、有同意但说明取消审核、撤回后失效均已验证。首次运行的合成心率记录缺设备时间来源，补录 `timeBasis=sdk` 后通过。
- `flutter test --no-pub test/ring_experience_test.dart` 通过 46 项，覆盖已发布说明和过期说明。

本次使用合成数据并在本地验证。中国站发布、截图所用 iPhone 和真实模型回包仍待验证。

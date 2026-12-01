# Say Ring 心血管健康与大屏共用报告

2026-12-01，Asia/Shanghai。修改和提交前核对后台基线 `f8bfe456ac20bf86c1c161704b85391f54c3a313`。

## 改动

- `apps/api/src/health-screen` 在既有 /global 下新增 Say Ring 本人接口。资料、静息血压来源、Framingham BMI 模型、共享授权和次数复用大屏逻辑。现有数据库表可用。后台的 Say Ring 报告和 AI 开关分别管理，默认关闭，首版仅适用于中国站。
- `apps/worker`、`packages/health-domain` 和 `packages/contracts` 让相同会员、相同证据和权限范围复用同一份大屏报告与任务。一次模型调用尝试生成中英文，翻译的依据必须对应主报告。保留生成前资格核验、重复请求复用和失败返还。
- `apps/api/src/ring-experience` 使用服务端核验的年龄、十年风险及可公开的 AI 结论生成固定快照，同时沿用七天有效期、访客回应、通知与回应时间。分享卡不包含问卷、用药、浏览者无需知道的原始测量或本人报告全文。
- 接口目录及 Say Ring 后台设置同步更新。其他客户端的 AI 设置保持原有判断。

## 验证

| 检查 | 结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm test`、`pnpm build` | 通过。API 1,751 项、Worker 176 项，另有共享包和管理端等通过。默认跳过需要独立数据库的用例 |
| `pnpm test:health-screen:database` | 临时 PostgreSQL 下 API 28 项、Worker 9 项通过。覆盖同一结果和摘要、并发只扣一次、共享报告授权、隐私与到期 |
| Worker 双语报告定向回归 | 10 项通过，包括翻译依据不匹配时保留主报告 |
| `pnpm api:docs:check`、`pnpm tools:test`、`git diff --check` | 通过。接口目录 693 项，脚本回归 160 项 |
| 隔离 HTTP 和浏览器 | 同一合成会员从 App 与大屏会话读取一致。中文 320 px 和英文 430 px 无横向溢出。访客回应落库，可以在分享记录读取内容与时间。短期过期样本无法访问 |

本机初次整仓检查遇到原生 Rollup 平台签名校验问题，使用经校验的 Node 22 后通过工具链检查。脚本测试初次缺少 `pwsh`，接入本机 PowerShell 后通过。存储路径测试初次受 macOS 临时目录别名影响，使用规范路径后通过。

## 上线与待验

该轮验证使用独立数据库、合成资料和测试分析输出。中国站新接口尚未部署，真实模型接入和用专用测试会员核对完整链路待验。部署后可按地区和产品分别启用报告与 AI。iOS、Android 真机及社交客户端的实际验收见 App 交付记录。

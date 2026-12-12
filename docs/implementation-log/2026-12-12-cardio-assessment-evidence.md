# 心血管 AI 仅有评估时的证据引用

开发基线为 `origin/main` 的 `1fafbc63c0514966eec938d8adf2d6b480f3cc04`。

## 原因与修复

静息血压评估与用户所选趋势周期分别计算。评估可用但同期没有有效趋势时，后台允许生成报告。旧提示要求按趋势给出解读，模型有时返回空引用或空解读数组，触发 `member_analysis:invalid_evidence`。只读核对任务与账本，确认失败后原扣次已返还。

- `apps/worker/src/member-health-analysis-worker.ts` 仅在风险评估已完成且筛选后的趋势为空时，按唯一可用的评估键请求摘要、观察和建议。模型需要显式返回该键。服务端将三项内容还原为原有报告结构并逐项校验，保留同一证据来源。旧格式中的空引用仍会被拒绝。缺少评估、存在趋势、常规健康报告均不能套用这个单项结构。
- 多指标心血管请求明确列出可用键和非空约束。单项解读限制无依据的分级和整体健康评价，区分手工参考血压与袖带手表来源。账号授权、任务幂等、计费、分享和历史结果保持不变，无需数据库迁移。

## 验证

- 中国站实际模型只使用人工构造的输入，不创建会员订单或重跑真实会员任务。旧请求复现空引用与空解读。候选请求首次发现手工参考值被误解为未实测，修订后分别用手录和袖带手表合成样例核对三项返回及来源。
- `pnpm --filter @saydian/app-worker exec vitest run src/member-health-analysis-worker.test.ts` 通过 13 项。覆盖仅评估的 7、30、90 天，缺项、未知键、误用其他指标、数值及用药等内容拒绝。
- `pnpm test:health-screen:database` 在独立本地 PostgreSQL 通过 34 项 API 与 10 项 Worker 测试。`apps/worker/src/member-health-analysis.database.test.ts` 复现空引用，重试成功写入三处同源引用，仅消费一次。另有最终失败单次返还与授权变化的回归。隔离测试库已清理。
- `pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm api:docs:check`、`pnpm contracts:client:check`、`pnpm tools:test`、运行制品与镜像分层检查、`git diff --check` 通过。

本轮使用现有中国站镜像导入和发布流程。上线版本和真实会员手动重试结果须分别核实。

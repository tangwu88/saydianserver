# 聚水潭订单自动同步（2026-12-19）

用户反馈聚水潭已发货，本后台仍待发货，需要手动同步。代码检查发现：`syncFulfillment` 只在后台操作创建任务时执行；会员访问也可触发单笔同步，但没有独立的定时订单调度。后台详情面板在 READY 后停止轮询，因此会一直保留旧快照。本轮没有读取生产凭据或查询真实订单，以上是代码定位结果。

## 实现

- 新增 `apps/worker/src/order-erp-scheduler.ts`，由已有 Worker 循环调用，每 15 秒扫描一次。优先排入至少一分钟未同步的 PAID/WAITING_FULFILLMENT 订单；已发货和售后订单按五分钟检查物流快照。每轮最多 20 笔，自动队列上限 100，跳过已在等待/运行中的任务和近期死信，避免绕过原重试退避。
- 使用现有 `JUSHUITAN_ORDER_DETAIL_SYNC` 和按订单/分钟唯一键，与页面触发任务去重；仅处理本系统接管且已关联有效 ERP 编号的订单。完成、取消、未付款和旧系统订单不参加自动扫描。未配置聚水潭不排任务。
- `commerce-job-worker.ts` 在聚水潭 Worker 原有维护/停写门禁内调用调度；调度失败只记不含供应商原文的错误事件，不阻断已有队列。继续复用原订单号、ERP 内部编号、店铺身份核对、状态迁移、版本冲突检查及物流入库逻辑，不新增退款或付款动作。
- `OrderErpPanel.vue` 在成功取得快照后继续每 15 秒读取缓存并通知父级更新订单状态/物流；只读角色不提交同步写请求。后台标签页隐藏时跳过读取，关闭详情清除定时器，失败保留原状态并自动重试。
- 采用后台轮询实现分钟级自动更新，不宣称秒级供应商推送；队列积压或供应商异常仍会增加延迟。没有新增接口、数据库迁移或生产配置开关。

## 工作区与验证

- 读取 AGENTS、handoff、最新支付宝与库存实施日志。原 `E:\saydian h5` 有其他未提交改动，保持原样；执行 status、remote、联网 fetch 后在 `E:\CodexData\codex-home\worktrees\erp-order-auto-sync-20261219\saydianserver` 创建独立分支，基线为 `269f472a743861cd7824ebb8fc06191b385e71eb`。没有可用的聊天 worktree 挂接工具。
- `pnpm install --frozen-lockfile`、`pnpm db:generate` 完成。根检查串行执行，日志位于 ignored 的 artifacts。
- 首轮 typecheck 发现新增测试的 mock.calls 数组访问可能为空，补上确定已调用的非空标记后通过；没有放宽类型检查。
- 定向 Worker 42 项通过（新调度 5 项、原订单详情 24 项、Worker 13 项）；最终详情面板 7 项通过，覆盖 READY 后自动更新、只读不排任务、关闭失效、隐藏暂停、网络失败保留状态与自动恢复。
- `pnpm api:docs:check`、`pnpm typecheck`、`pnpm test`、`pnpm build` 通过；全量阶段 API 1845 项、Worker 215 项通过，153 项既有数据库测试按开关跳过。随后新增隐藏/网络轮询测试，定向重跑全部 7 项通过。
- `pnpm tools:test`（部署脚本、H5 流程及契约）、`pnpm contracts:client:check`、补充测试后的后台 typecheck 和 `git diff --check` 全部通过。提交前重新 fetch，origin/main 仍为本轮基线269f472，无远端变更。本轮没有登录生产后台操作真实订单或切换生产版本；云端和生产状态以实际 Actions / readiness 另验。

## 用户授权后的中国站发布

- 用户随后要求“上线”。[PR #83](https://github.com/tangwu88/saydianserver/pull/83) 的 CI `50442244712` 对源码 `4ba60c81dbfab6157ec9eafc2f07acb16cc297b5` 全部通过。确认主线仍为基线269f472后，仅将本轮修改合入 `1e2b74f59024aabd189f4dc3ddacadd6b5e1a06c`，合并标题带 `[deploy cn only]`。合并后的文件树与已验收 PR 完全一致，无新增迁移。
- [主线 CI 与自动部署 50450403650](https://github.com/tangwu88/saydianserver/actions/runs/50450403650) 的 verify、resolve、deploy 全部成功，美国站发布跳过。
- 增量制品 `17294821965`：实际补丁 5,686,063 字节，复用 24/35 blobs，基线269f472。CI 输出 `runtime_delta_prepared`，服务器输出同版本 `runtime_delta_verified`；目标原始 tar SHA-256 为 `55c6c1d0878649ddd253934cebbba044f85e624be99d809e9cd97d25b580a3c4`。服务端保存基线10秒、还原4秒、加载6秒；从传输开始到完成发布共435秒。
- 服务器确认 API/Worker/Admin 三个镜像均为目标版本，数据库返回 `No pending migrations to apply`。没有调用手工订单刷新或修改真实订单、卡片、库存进行测试。
- 发布后独立验收：`/health/ready` 与 `/global/health/ready` 都为 ready、database ok、revision `1e2b74f59024aabd189f4dc3ddacadd6b5e1a06c`；后台首页、订单管理、商城和下载页均返回200。实际 `/admin/assets/index-BFCJBKrr.js` 包含 OrderErpPanel 的自动定时读取和隐藏页面暂停代码。
- 原始验收回执、主线和发布日志保存在 ignored 的 `artifacts/production-receipt.json`、`main-ci.log`、`deploy-final.log`。这轮确认部署版本与静态资源，未将截图中真实订单的具体状态标记为已读库核验。
- 本段发布证据仅补记到功能分支文档，显式暂存日志文件并检查差异；不向 main 再推提交，避免重复触发上线。

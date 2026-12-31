# 商城活动选品

基线为中国站 `12d13ec`。原选品页使用扁平 SKU 搜索，最多返回 50 行且没有分页。新页面按商品分页，支持商品名、商品编码、规格名及 SKU 编码搜索。搜索命中某个规格后仍能展开同一商品的全部启用规格。新建和编辑活动共用选择器，跨页暂存、整组选取和取消操作均保留已配置的活动规则。沿用每个活动最多 200 个规格的约束。

- 在独立本地 PostgreSQL 执行 `pnpm db:deploy`，随后开启 `RUN_CAMPAIGN_DB` 执行 `vitest run src/commerce/commerce-campaign.database.test.ts`。两个用例通过，覆盖 13 件商品分页、同款 62 个可选规格、禁用规格排除、按末尾规格检索，以及原活动下单和取消流程。
- `pnpm typecheck`、`pnpm --filter @saydian/app-admin-web build`、`pnpm api:docs:check` 和 `git diff --check` 通过。首次类型检查发现复选框事件参数缺少类型，改为直接使用组件事件值后通过。
- 使用本地构建、模拟接口和无头 Edge 验证跨页批量添加 63 个规格、搜索 SKU、禁止重复添加、取消选择及保留已填活动价。生产活动和订单未参与测试。

- 2026-12-31T06:54:34.4173500Z：pnpm.cmd api:docs:check，退出码 0。

- 2026-12-31T06:57:49.7123547Z：pnpm.cmd tools:test，退出码 0。

- 2026-12-31T06:58:25.6075798Z：pnpm.cmd typecheck，退出码 0。

- 2026-12-31T07:00:39.5880998Z：pnpm.cmd test，退出码 0。

- 2026-12-31T07:01:21.1712778Z：pnpm.cmd build，退出码 0。

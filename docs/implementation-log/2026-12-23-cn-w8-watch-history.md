# 国内版 W8-Ultra-R 本人血压历史回读

2026-12-23 在独立分支从中国站与 origin/main 一致的 5c900a3 修改。该版本含国内版 365 天会话、分享标题、关联域和苹果信息更新。原验收分支 8afe639 单独保留。工作树用于分支发布，按主线专用脚本的检查项分别核对远端、基线、明确文件和非强制快进。

## 原因与范围

真机使用当前会员同步手表已有记录，通用本人接口能找到同条记录，国内版专用查询被指标白名单排除。health.controller.ts 仅为 saydian-app-cn 的混合查询与 blood_pressure 查询传递单独的手表条件。health.service.ts 在分页前要求已认证用户、血压、W8-Ultra-R、watch_history、wearable 和设备键同时匹配。设备键供客户端复核，原始设备标识不在查询参数里。原客户端无可选 vendor 字段，型号与来源来自已有上传字段。其他指标、Say Ring U19、关爱权限和上传逻辑不变。无迁移、不改历史数据、会话、分享和业务开关。

## 本机验证和上线边界

- cn-health-display.test.ts 新增混合列表、单项、游标、账号、来源和产品隔离检查。与 say-ring-ios-health-read、health-reliability 合计 35 项通过。
- 初次桌面内置 Node 无法加载 Rollup 本机模块，改用独立 Node。macOS 短路径临时目录导致上传测试拒绝初始化，改用独立的真实路径后重跑全套，不放宽路径校验。
- 串行 pnpm api:docs:check、pnpm typecheck、pnpm test、pnpm build、pnpm tools:test 均通过。API 1856 通过、143 按环境跳过，Worker 215 通过、10 跳过，管理端 374 通过。node --test deploy/scripts/*.test.mjs 共 46 项通过。运行 deploy/scripts 下三套 Python 用例、tools/runtime_image_delta_test.py 和 tools/test-gift-erp-readonly.py 通过。contracts 无差异，git diff --check 通过。
- 仅触发中国站发布。完成需再核对 Actions、两个 readiness 和当前账号专用接口的记录标识、时间、双值及设备键。日志不保留个人标识和读数。本次不提交或发布移动端应用。

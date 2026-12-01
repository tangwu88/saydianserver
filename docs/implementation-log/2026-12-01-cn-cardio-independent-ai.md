# 2026-12-01 CN心血管AI独立控制

用户选择心血管AI专属开关，其他AI继续隐藏。源代码基线main=d86c794，工作分支原6d06d92只包含上一轮发布回执，fetch无新main；新分支codex/cn-cardio-independent-ai-20261201保留该记录。客户端基线c63b72a，版本拟升1065，正式证书和默认名不变。

修改原因：专属报告此前继承hideAi；实际CnSettingsPanel保存AI时还可能遗漏cardiovascularEnabled。新增严格布尔cardiovascularAiEnabled，缺省关闭，不继承通用AI。API/Worker共用同一规则，会员专项说明/授权、数据资格、幂等扣次与失败返还继续执行。两处管理入口完整读取/保存专属值，服务端兼容旧表单遗漏字段时保留已有布尔值，禁止改其他产品。无结构迁移，无真实会员写入或生成。

本轮将串行运行根级类型、全仓测试、构建、接口目录及部署工具门禁，并通过原CI真实PG验证独立开关/并发/授权与Worker返还。已有GHCR发布多次超时，本次拟跳过两站自动部署（保留CI全部验证），导出同CI原镜像并经既有受限备用通道导入，最后仅手动发布中国站；不重编译、不seed、不改变业务开关。上线前后只改CN新开关，hideAi=true保留，其他配置摘要核对。结果和失败保留后附。

实现采用既有事务内pg_advisory_xact_lock的executeRaw模式，串行保留旧表单遗漏的CN专属布尔值，不回存未知字段。API实库夹具同时验证旧表单只改hideAi不会清除专属开关；Worker增加通用隐藏仍启用专属报告的正向合成供应商案例，以及专属关闭/撤回时零调用与单次返还。文档681条目录已更新，路由未新增。

本地定向健康域50、API后台34、管理UI84通过。一次错误的pnpm筛选器未匹配包并返回0，未计作通过，改用实际apps/admin-web目录执行并通过。首轮全量测试中，兼容入口动态标签不再包含原静态文本，导致既有模板断言失败；兼容入口保留原标签，实际CN面板明确通用AI、专属开关及说明，复测全仓成功。相关失败日志保留server-test.log及admin-ui-targeted.log。

最终pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check、pnpm tools:test和git diff --check通过，源代码无结构迁移。实际数据库API27/Worker9在本地跳过，必须以新CI为准。生产只读基线已保存：hideAi=true、sleepAiEnabled=true、cardiovascularEnabled=true，双总开关true，16项集成，专项说明已经审阅发布。尚未改生产开关、真实会员授权或次数；发布后实际回执另记。

## 主线并发更新的保留

发布前再次fetch发现main已新增b8a5b3e客服首次咨询自动回复，立即停止原推送，先提交本轮9a3d3ae checkpoint，再无冲突合并origin/main为e5c3f38，保留新增客服界面、策略、测试及CI实库步骤，不覆盖或强推。随后重新执行全部服务器门禁。该主线CI46569890559与自动部署均已成功，确认当前注册表通道已恢复；因此实际发布改为标准[deploy cn only]自动路径，先前考虑的跳过自动/备用通道计划不执行，只有发生真实失败时才复用原镜像恢复。

合并b8a5b3e后再次串行typecheck、test、build、api:docs:check、tools:test及diff检查全部通过；API1751成功/132环境跳过，Worker176成功/9数据库跳过，健康域50及后台357、伙伴86、商城223通过。日志server-merged-*.log保留；此前未合并版门禁不替代此次结果。

## 实际发布及独立开关回读

main f8bfe456ac20bf86c1c161704b85391f54c3a313 的CI46576975148 verify成功，真实PostgreSQL API27/Worker9通过，包括通用隐藏仍能完成专项任务、专属关闭或撤回的零供应商调用及单次返还；客服新实库步骤一并保留并通过。自动国内发布在拉取API镜像后达到60分钟，整体cancelled，服务仍为b8a5b3e，美国站跳过。日志job-142406935470.log保留。

只读原镜像导出46580217357成功，artifact15454024782，373031834字节。尝试原OCI镜像8MiB SSH分片通道46586886456，一小时仅校验chunk000至006后超时，未导入完成或切换服务；记录实测带宽，不再以该路径较快为假设。运行中读取日志返回临时blob404，完成后已取回581行日志。首次HTTPS调度遇RemoteDisconnected，列出runs确认未创建后才重试，避免重复发布。随后使用原artifact的HTTPS导入46597619870于07:43:28Z成功，没有重新编译；三镜像OCI/修订校验完成，未重启业务。日志及失败都保留在任务目录。

原镜像离线部署46602074004于07:54:53Z成功：生产备份、无待迁移、双地址readiness为f8bfe45，原业务开关保留。没有新增结构迁移或seed。之后只在cn_app_display增加cardiovascularAiEnabled=true，保留hideAi=true、sleepAiEnabled=true、cardiovascularEnabled=true；两个总开关原为true，未改。保存后回读，其他设置、全部16项集成及全部法律文档与操作前完全一致；新status/consent/reports匿名401。用户授权及次数没有被代操作，真实供应商报告生成未验收。

后台入口为客服与更新→赛电健康功能设置→AI显示，专属AI已启用，通用AI仍隐藏。需1065或更新支持版本；1064旧包仍保留。客户端1065及实际生产回执记录在其仓库。本段仅补最终回执并推功能分支，保留main及线上f8bfe45一致，不因文档重复部署。

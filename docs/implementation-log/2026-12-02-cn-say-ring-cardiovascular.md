# CN心血管与Say Ring共用报告结构

用户明确要求CN客户端替换为最新Say Ring心血管模块。服务端从origin/main a60d164独立worktree开始，保留Say Ring全部最新逻辑；CN继续使用已有本人接口、cn_app_display开关与saydian_cn_cardiovascular_analysis专项同意。新增CN返回同结构趋势和经过服务端当前报告核对的公开卡，分享仍使用saydian-app-cn分区、七天到期、原历史/回应/通知；不允许前端传结果、跨产品快照或通用接口伪造心血管数据。

无迁移、清库、密钥/配置更改。计划CN与Say Ring互不串用测试、报告状态/摘要变化、AI关闭及未授权不公开AI、并发重试和过期，根级类型/测试/构建/接口文档/工具串行检查，真实数据库CI与实际生产发布分别核对。

离线锁安装和Prisma生成通过，首轮根级typecheck通过。接口目录生成首轮因缺CnCardiovascularController.share解释立即失败，补专属条目后重新生成；保留首轮日志。更新真实Nest实库夹具的第三项依赖，避免把DI失败当作实现通过。增加CN分区、输入/报告变化、独立开关、前端伪值忽略和Say Ring默认行为回归。

根级typecheck/test/build、683接口检查通过；API1758、Worker176、健康域50、后台357等通过，真实数据库29/Worker9在本机无PG环境跳过，需CI实跑。tools首轮缺jq（11项失败），第二轮未使用Windows夹具SAYDIAN_JQ路径转换仍失败，第三轮改用既有jq夹具后仅回滚用例因Windows冷启动40个探测进程超过原30秒中断；隔离重试同样复现。仅把该测试夹具Windows上限改为120秒，Linux与生产发布超时完全不变，并重新验证。另补旧debug单项分享kind显式拒绝，不能把旧页面预览的一项扩为新卡的多项公开数据。

第四轮最终根级typecheck/test/build、683接口目录、tools:test全部通过。API1760、Worker176、健康域50、后台357、其他模块通过；工具首段60、H5流程62和H5契约38全部通过。Windows测试夹具120秒仅修正宿主进程冷启动超时，Linux/生产逻辑未改，重跑回滚断言通过。真实数据库新增CN分享/跨产品拒绝/并发重试/数据变化/过期29项与Worker9仍须CI执行；将推送CN范围发布，未修改生产业务开关、用户数据或供应商配置。

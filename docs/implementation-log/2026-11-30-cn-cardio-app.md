# 2026-11-30 CN APP原生心血管报告

用户确认完整流程在APP完成，基线origin/main=4b0372c，worktree独立，原始工作区脏文件保留。复用现有HealthScreenService与Framingham确定性结果、会员资料/静息参考/授权/扣次/异步任务，不使用管理员绕过；添加CN正常JWT自助适配与私有子开关、后台配置、产品来源及Worker后续复核，原会员大屏/伙伴/管理员路径保持。

新流程不自动上传旧本地参考值、不代会员同意或扣费，不启用系统推送、供应商、停写开关或其他APP。计划串行根级类型/测试/构建、API文档及发布检查、真实数据库鉴权/权限/扣次隔离与兼容升级测试，运行命令、失败与结果后附。

## 实现与本地验证

正常会员JWT自助入口为health/cardiovascular-cn，全部从CurrentUser取会员，不接受目标会员ID或管理员绕过。14个入口涵盖开关、基础资料、四问卷、血压计参考及撤销、确定性风险、独立说明/授权及撤回、生成、状态和历史分页。复用原HealthScreenService及事务/Outbox/次数，独立sourceProduct和CN授权快照；MemberHealthAnalysis仅新增可空sourceProduct列，旧行和旧接口默认分支不变，新增SQL摘要登记兼容清单。

cn_app_display新增严格布尔cardiovascularEnabled子开关，缺省关闭；与中国站大屏总开关及心血管开关共同执行。AI另验hideAi、单独文档saydian_cn_cardiovascular_analysis和ConsentRecord，不改变通用健康或周期授权。cn_health_display关闭的指标在新聚合前过滤，旧报告与Worker任务前/落库前重验，授权或规则失效时沿用原失败返还。查询说明及撤回在功能/AI关闭后仍可经正常会员JWT执行，新增授权继续遵守开关与停写限制。后台独立开关及中文专项说明编辑入口已补。

首轮类型检查发现把Nest方法Header用于类，改为逐方法no-store后通过。首次全测发现旧CN设置编辑夹具未包含新增开关的缺省false；更新夹具后全仓通过，其他并行包的IPC关闭是该失败的次生中断。Prisma格式化使用正式prisma format；此前Prettier无Prisma解析器的尝试仅记录工具错误，无SQL改动。最终类型、全量测试、构建、681条接口目录检查及tools/H5门禁通过；API1736通过、131数据库项在本机跳过，Worker176通过、8数据库项跳过，健康域44、后台357、伙伴86、商城223通过。tools/H5三组60/62/38通过。真实隔离数据库新增CN授权/并发单扣次/跨账号/开关独立及JWT HTTP、Worker关闭AI/撤回后零供应商调用与单次返还案例，交由CI已有真实PostgreSQL组执行，不把本机跳过记为通过。

私有原始日志保存在D:/Codex-CN-CARDIO-20261130。生产集成只读核对：已有AI处于CONFIGURED，模型qwen3.8-flash，基址maas.qianwenaiapi.com/compatible-mode/v1，有密钥；没有读取或改变密钥。该基址与千问AI平台公开说明示例一致。独立中文说明记录实际处理范围及端点；只有用户本人同意并主动确认生成才发送。本阶段未上线、开启新子开关、改真实资料、生成报告或扣次，发布结果随后补记。

服务地址与[千问AI平台公开示例](https://platform.qianwenai.com/docs/developer-guides/run-and-scale/safety)交叉核对。用户明确由本人替换外部隐私网址；APP内置、后台正文及交付HTML版本同步，外部网址不冒称已替换。新增个人授权查询/撤回特例使开关关闭后仍可行使选择权，不恢复生成资格，也不改变业务停写/供应商开关。

## CI 鉴权夹具修正

33512a9 的 CI 46407406557 在真实 PostgreSQL 组 26 项通过，新增 HTTP 有效 JWT 案例返回 401 而不是 200，因此流水线未进入发布。复现确认 tsx/esbuild 转译的 UserAuthGuard 和 CnCardiovascularController 均缺少 design:paramtypes，导致 Nest 测试夹具未注入数据库；生产 tsc 配置会生成该元数据。仅在测试夹具注册与源码构造函数一致的依赖元数据，保留真实 JWT 签名、真实会话查询、跨账号约束及撤销校验，不修改生产守卫或绕过鉴权。完整日志保留在任务目录 job-141809218218.log；修正后再次提交 CI 实库验证，不将本机跳过的数据库测试计为通过。

修正夹具后，2026-11-30 再次串行执行 pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check、pnpm tools:test 及 git diff --check，全部退出码0。日志 server-ci-fix-*.log 保存在私有任务目录；真实数据库仍以新CI为准。

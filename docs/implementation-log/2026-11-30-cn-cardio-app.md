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

## 生产发布最终回执

d86c794 的 CI 46411164406 中 verify 于11:48:30Z成功，实际PostgreSQL自助/并发/授权API组27项、Worker组8项全部通过；兼容升级及镜像检查通过。原自动部署在Pulling runtime image api后达到60分钟时限，12:48:56Z整体cancelled，不是验证失败，服务未切换。失败日志job-141827401772.log保留。

先只读导出同CI原始镜像，46414564330成功，artifact15376118399；没有重新编译。待旧任务结束后，HTTPS原始镜像导入46422911386于13:29:22Z成功，三个OCI镜像ID/修订校验通过，没有重启应用。随后离线生产部署46429571362于13:36:39Z成功：124秒备份/隔离恢复、仅新增20261130150000_cn_cardio_app兼容迁移、双readiness均为d86c79493f2993375b3d8f0ca7e33e764593f86f，现有业务开关保留。美国站跳过。

生产只新增本APP cn_app_display.cardiovascularEnabled=true，原hideAi=true、sleepAiEnabled=true原样保留；总大屏和心血管总开关此前均为true，未改动。status/consent/reports匿名访问均401，未使用管理员令牌替代会员令牌。CN中文隐私/协议配对saydian-cn-zh-2026-11-30-r1及独立说明saydian-cn-cardio-ai-2026-11-30-r1已发布、匿名全文逐项回读；其他产品法律文档和16项集成与发布前摘要完全一致，CN推送仍DISABLED。未修改真实会员资料、授权或次数，未调用真实AI生成。AI开放方式仍待用户选择，不能把原“隐藏AI”关闭或宣称生成功能已开放。

客户端正式1064的APK和sdys.html已交付目录备好，用户明确自行替换外部网页。手机未连接，未进行真实测量、完整会员生成/扣次、iOS或鸿蒙原生验收。本段仅补发布回执，保留已验证d86c794为main及生产版本；文档提交只推工作分支，不触发新生产发布。

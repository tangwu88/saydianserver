# CN心血管与Say Ring共用报告结构

用户明确要求CN客户端替换为最新Say Ring心血管模块。服务端从origin/main a60d164独立worktree开始，保留Say Ring全部最新逻辑；CN继续使用已有本人接口、cn_app_display开关与saydian_cn_cardiovascular_analysis专项同意。新增CN返回同结构趋势和经过服务端当前报告核对的公开卡，分享仍使用saydian-app-cn分区、七天到期、原历史/回应/通知；不允许前端传结果、跨产品快照或通用接口伪造心血管数据。

无迁移、清库、密钥/配置更改。计划CN与Say Ring互不串用测试、报告状态/摘要变化、AI关闭及未授权不公开AI、并发重试和过期，根级类型/测试/构建/接口文档/工具串行检查，真实数据库CI与实际生产发布分别核对。

离线锁安装和Prisma生成通过，首轮根级typecheck通过。接口目录生成首轮因缺CnCardiovascularController.share解释立即失败，补专属条目后重新生成；保留首轮日志。更新真实Nest实库夹具的第三项依赖，避免把DI失败当作实现通过。增加CN分区、输入/报告变化、独立开关、前端伪值忽略和Say Ring默认行为回归。

根级typecheck/test/build、683接口检查通过；API1758、Worker176、健康域50、后台357等通过，真实数据库29/Worker9在本机无PG环境跳过，需CI实跑。tools首轮缺jq（11项失败），第二轮未使用Windows夹具SAYDIAN_JQ路径转换仍失败，第三轮改用既有jq夹具后仅回滚用例因Windows冷启动40个探测进程超过原30秒中断；隔离重试同样复现。仅把该测试夹具Windows上限改为120秒，Linux与生产发布超时完全不变，并重新验证。另补旧debug单项分享kind显式拒绝，不能把旧页面预览的一项扩为新卡的多项公开数据。

第四轮最终根级typecheck/test/build、683接口目录、tools:test全部通过。API1760、Worker176、健康域50、后台357、其他模块通过；工具首段60、H5流程62和H5契约38全部通过。Windows测试夹具120秒仅修正宿主进程冷启动超时，Linux/生产逻辑未改，重跑回滚断言通过。真实数据库新增CN分享/跨产品拒绝/并发重试/数据变化/过期29项与Worker9仍须CI执行；将推送CN范围发布，未修改生产业务开关、用户数据或供应商配置。

CI46852821077首轮因npm TypeScript元数据超时失败；同SHA重跑依赖成功，完整类型/测试/构建和普通实库通过，心血管实库28通过/1失败。新增测试把RingExperienceService.react的产品标识误当作第二参数actorId，实际产品是第三参数；创建、同token并发与跨产品拒绝已通过，回应按默认Say Ring隔离被正确拒绝404。修正夹具为undefined actor+CN第三参数，生产源码/客户端/APK不变，重新根级门禁和CI实库验证；未部署失败版本。

夹具修正后根级typecheck/test/build、683接口目录及tools:test全部重跑通过（日志server-*-ci-fixture-final.log），生产源码和APK不变。提交修正后继续实际PG验证，未把本机数据库跳过计作通过。

0b8ae18的CI46856990763中verify143375995264于10:16:06Z成功，完整类型/测试/构建、迁移及普通实库、隔离CN路由/恢复检查通过，心血管实际PG29项与Worker9项全部通过。原始完整日志971990字节保存在本地任务目录，不能用较早跳过数据库的普通测试步骤替代这一实际结果。客户端随后补齐Say Ring a6e69a9实名回应说明和权限引导，1068完整1861/UTC552/原生160、Debug/正式Release与验包通过，已推送817f916a；未新增真实回应或改变生产开关。

正常部署143384547377在10:17:01Z进入API原始digest镜像拉取，11:16:40Z达到工作流超时，被系统取消；verify成功保留，不能把整体cancelled写成正常部署通过。原始镜像导出46860650786已成功，备用产物15591819997（373040811字节，sha256:8a1b1a71d0949fad754f46588a8fab5a82dd81584e127f3a3acb8106bc40b2c8）由同一CI已验收镜像导出，无重建。排队的HTTPS导入46862135234于11:16:45Z开始，仅导入原始镜像，不重启应用。旧线上仍为a60d164，后续必须等导入和实际部署成功，并核对双readiness及新CN分享路由401后才能称已上线；没有提前排第二个pending部署去挤掉导入任务。

## 最终生产发布回执（2026-12-02 19:58北京时间）

HTTPS导入46862135234于11:53:04Z成功，三个原始镜像ID及revision已验证，导入过程没有重启应用。再次只读核对远端main仍是0b8ae18后，显式部署46875900077（offline_images=true，first_cutover=false）于11:56:41Z成功；三个镜像直接使用已验收本地ID，没有重新构建或再拉取。发布脚本确认Unified release verified，备份目录20261202T115542Z-0b8ae18de9d1-27576，原生产业务开关保持。

11:58:20Z公开最终复核：/health/ready与/global/health/ready均HTTP200、database=ok、revision=0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5；CN显示仍hideAi=true、sleepAiEnabled=true，CN ring sharing/care=true、firmware=false，与发布前一致。匿名空请求POST /global/api/saydian-app/v2/health/cardiovascular-cn/shares从旧版本404变为401，证明新会员鉴权路由生效，未发送真实分享或操作会员资料。CI、导入、部署完整日志及最终公开快照保存在D:/Codex-CN-SAYRING-CARDIO-20261202。没有使用额外SSH分片备用方案、没有改US/供应商/协议/推送/在线APK更新清单。最终回执只推送工作分支，避免main纯文档提交再次触发生产发布。原失败记录保留；真实会员AI生成/扣次/分享、iOS/鸿蒙原生仍未验收。

# Say Ring 心血管年轻用户评估

用户要求30岁以下也能评估、心血管分享复用微信卡片，并明确接受20～29岁使用30年长期风险；实际年龄满30但参考年龄低于30显示＜30岁，不外推精确年龄。原E:/saydian h5有别的工作，未覆盖；已读AGENTS、handoff和最近实施记录，fetch后从origin/main=d29a168126dd675765b52444806d2ad63afa7bd1创建隔离分支codex/cardio-young-risk-20261204。Start-Change限定main，采用隔离分支等价检查，提交前重新fetch。

## 模型与边界

保留30～74岁原2008十年BMI公式、对象形状、风险年龄边界及旧报告摘要。20～29岁新增2009 Framingham full-CVD BMI三十年模型，含非心血管死亡竞争风险；不乘十年概率、不夹年龄、不生成年轻用户心血管年龄。20岁以下/74岁以上不外推。年轻模型面向无心血管疾病及癌症人群：本次请求显式提供cancerHistory=false才计算，未知需补充、已确诊不适用；仅本次评估传递，不改持久化问卷/schema、不向AI传递癌症回答。

官方来源：https://www.framinghamheartstudy.org/fhs-for-researchers/fhs-risk-functions/cardiovascular-disease-30-year-risk/ ；原十年模型：https://www.framinghamheartstudy.org/fhs-for-researchers/fhs-risk-functions/cardiovascular-disease-10-year-risk/ 。只读下载官方Final_RISK_SCORE_bmi_open.xls，SHA256=41f948ed2309af4eab883ee1cc659a52cf1f9dc339aef23241de2ffd07760ae3；CVD_BMI E/J列第2～1341行1340对基线数值存入源码事实表，未提交整表、第三方JS或任何客户数据。计算函数与工作簿50岁男性缓存31.03755034277904%一致。探索阶段首项误用1-变换生存率，发现与缓存微差后改为工作簿初始hazard；正式函数/测试使用修正后的计算。合成20/25/29岁男女、较高风险组合逐项回归。

契约新增可选horizonYears/risk30yPercent和本次cancerHistory，API读取、摘要核验、生成及分享复算全链路传递；Worker明确30年期限、风险年龄为空，原AI禁止生成概率/处方规则保留。共享卡片只包含服务器选定的30年概率，不公开血压/癌症问卷；网页与APP均标注期限。App改动在SayRing独立仓库，同一功能日志记录微信原生通道及布局验收。

## 验证

依赖安装、Prisma生成已执行；待补齐定向/实库/完整串行检查、CI、线上版本。iOS构建在Windows不可执行，未宣称通过。无迁移、维护/写入开关改变、客户测量或生产数据写入。首次工具读取路径/通配符错误已改为正确目录/显式文件；不据失败读取修改代码。

## 完整检查与基线更新

首次typecheck发现共享Vue缺少新issue映射，补齐对应30年展示/资格选择；新增PG回归直接访问Prisma JSON fields触发类型错误，改为结构断言，不改生产逻辑。修正后完整typecheck、test、build、api:docs:check(687路由)、tools:test(60+62+38)及diff --check通过。探索/失败记录保留在本机任务目录。独立30年函数58项领域测试含官方缓存对照、年龄边界、未知资格；API新增server-only30年分享、严格布尔与篡改拒绝，Worker确认30年期限且癌症回答不传外部AI。

检查期间origin/main从d29a168前进到599ce56ca354b6edfe95281e9201d89ebdc70230（仅兑换卡关联售后展示）。已停止原基线发布，git stash push -u完整保留本轮，未删除该安全stash，干净隔离分支rebase到599ce56再apply，所有生成文件及api-notes自动合并无冲突；重新生成接口目录、串行执行全部门禁通过。保留他人售后更新，无强推。最终本地测试：contracts152、health-domain58、worker203/9依赖PG跳过、API1776/139依赖PG跳过、admin361、VIP86、download47、commerce33、migrator11。新增年轻用户真实PG计算/七天分享/摘要变化测试随既有CI隔离health-screen套件执行，本地无Postgres，尚不能把跳过算通过。

准备提交显式文件及本日志、PR CI；只有CI实库通过才允许合入与CN自动发布，保持US/维护/数据库及现有功能开关。后续核对精确线上revision，不将推送当作部署。iOS产物仍需Mac，用户微信实际发送另验。

## PR、正式包及发布等待（进行中）

PR80（ee2c421）完整CI=47308749544通过，隔离health-screen PostgreSQL套件包含年轻模型/服务端复算分享回归成功；按CN-only合入main=d300d5ec51ba54a2a578e15ba1b915a8a95c35f2。main CI=47310752180的verify及实库门禁再次成功、US跳过，CN自动部署停在镜像拉取。App源码15aea1b已推送原跟踪分支，正式APK1345及全部验收记录见SayRing仓库本轮日志。

18:27只读SSH实测：原API镜像下载PID3753335已运行16:40，镜像sha256:8293df63c10072ac9b41649f6a0a172855d8e924d1ba3f4bcdf226ab1770fbdc；当前服务仍599ce56且健康、磁盘96GB可用，未修改容器/配置/客户数据。首次本地启动脚本嵌套here-string解析失败，拆为文件并修正PowerShell7进程级脚本执行方式后才实际进入认证；密码由用户在SSH窗口输入，未收集或记录。

备用镜像通过现有Export runtime images流水线47316438261从原CI导出并校验，非重建；artifact15831037465，373131249字节，GitHub archive digest=sha256:a890ef24f8150ea1560fb6dec222845da7eecf9d96b0d2fcf80c02e810549d95。用户明确批准仅停止该下载、导入同版并恢复CN发布。启动带精确PID/命令/旧revision核验的终止操作时，工具自动审批仅返回blocked by policy；进程启动被拒，未发送任何终止信号。没有换壳或通过其他接口终止进程，已告知用户。采用更保守的既有60分钟下载超时，不再直接停止PID；通过现有export-runtime-images工作流排队同artifact的HTTPS import（仅导入、不切换应用），待原发布自然释放锁后执行，成功后才调现有offline_images发布。该后续尚未完成，不能把源码/镜像/客户端包完成当成线上生效。

## 线上最终验收完成

原main CI的verify成功，CN自动部署因既有60分钟上限于19:10结束（整体conclusion=cancelled，不把它记作部署成功）。随后同artifact的HTTPS恢复工作流47318181081成功，完整373131249字节分块下载及哈希/OCI ID核验、原始镜像导入完成；未重建镜像、未发终止信号、未使用任何替代接口停止进程。临时只读进度窗口未被认证，已关闭未连接服务器的本机窗口，不再需要用户输入密码；没有从该工具读取任何客户数据。公开已完成job日志仅投影数值下载进度，不回显凭据/签名URL，文件只留本机任务目录。

恢复期间本机GitHub代理出现TLS握手超时；首次恢复发布在第一项只读main核验就失败，未发POST。通过无凭据连通性检查确认直连API正常，保持TLS验证与相同GitHub授权后改用直连；严格重新检查最新main、成功import的SHA，才单次调既有Deploy production的offline_images=true、first_cutover=false。没有重复调度、放宽身份/摘要校验、修改原镜像或生产维护配置。

最终CN发布47331347122：resolve/deploy均success。20:11之后实际/health/ready及/global/health/ready都返回ready/database=ok/revision=d300d5ec51ba54a2a578e15ba1b915a8a95c35f2。只读GET /global/say-ring/share返回27519字节的新页面，核对risk30yPercent及“30年长期风险模型”标记均存在；未创建测试分享、未查询或更改真实会员健康资料。US未部署，现有业务/维护开关及账号、绑定和历史数据保持。功能源码已上线；本日志后续仅推原功能分支，避免证据文档再触发生产发布。

仍未验收：真实年轻会员完整交互、当前正式包的真机微信实际发送、iOS二进制（Windows无Xcode）。数值、权限、条件未知处理、摘要复算与公开字段边界已由官方缓存、隔离实库与Flutter回归覆盖，不能把它们等同于上述真人实测。本轮正式APK由SayRing仓库交付，尚未覆盖手机。

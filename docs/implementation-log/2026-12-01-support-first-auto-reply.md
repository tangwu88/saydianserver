# Say Ring 客服首次咨询固定自动回复

用户要求后台增加固定自动回复，采用每个新会话客户首次咨询一次的方案，现有App继续接收普通客服消息。本轮从fetch后的origin/main=d86c79493f2993375b3d8f0ca7e33e764593f86f新建codex/support-auto-reply-20261201工作树；原工作区/分支及脏文件保留。已读AGENTS、handoff、最近分享署名及11月30日实施记录。Start/Publish-Change工具硬编码main，独立工作树采用等价的显式文件/日志、串行完整检查、二次fetch和非强推流程。

## 实现及范围

- 后台在线客服→客服与常见问题设置，增加首次咨询开关、中文文案（启用时必填）与英文文案（可选，空时用中文），每项最多1000字符；旧配置缺字段默认为关闭，公开online-config不暴露后台文案。发布不自动启用或改生产配置。
- 客户第一条成功入库的文字/图片才触发，单纯打开会话不发；有效会话行锁内判定lastCustomerSeq=0，客户消息与固定回复在同事务按顺序入库，保持发送回执原seq。重复clientMessageId先返回原回执，并发第二条/后续重进/旧会话不补发。人工接入/结束/已有分配不发，原人工队列和AI consent/任务保持；固定消息不调用外部模型、不生成通知/推送。
- 使用既有ai/自动应答消息通道及序号回放，不加App消息类型；正文明确带【自动回复】/[Auto reply]，旧App会显示在现有AI客服气泡。无SDK/健康/账号/诊断改动，不打新APK，不做数据库迁移。中文/英文真实文案由管理员保存，未启用前业务不变。
- 新增配置/策略专项与独立PostgreSQL/HTTP回归；CI另建符合原护栏的sayring_qa本地临时库，不放宽生产/测试库识别。验证并发与重试仅一次、启用不补发、人工接管不发，以及现有客服鉴权/SSE流程。

## 命令与当前结果

- status/remote/fetch均成功，独立树HEAD与main相同；pnpm install --offline --frozen-lockfile、pnpm db:generate、contracts build通过；锁文件未变。
- 首轮support-auto-reply.test.ts专项13项通过；prettier格式化五个明确修改文件。读取中几次使用了不存在路径，改用rg实际路径；未据失败读取修改其他项目。检查发现公开会话不含lastCustomerSeq，实库断言改用独立Prisma读回，避免以不存在的公开字段误判。
- 后续串行pnpm typecheck/test/build、api:docs:check、tools:test及git diff --check；最终结果待追加。本机没有Docker，不把未运行的独立数据库测试或未部署的源码写成上线成功。

## 本地最终检查

- 串行pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check、pnpm tools:test全部通过，diff检查通过。API1749项成功/132按环境跳过，Worker176成功/8跳过，其他工作区通过；接口目录681条。工具/部署60、H5流程62、契约38全部通过。详细日志在Git外E:/SayRing-support-auto-reply-20261201-artifacts。
- 实库用例为本轮独立配置，强制启用仅隔离库的测试配置，不依赖其他旧用例先运行；原online-support完整历史套件不扩大验收，本次CI只选择新增用例。补充真实SSE回放、AI consent任务仍保留、首张图片触发，随后API类型检查和13项策略专项再次通过。保留本机数据库跳过事实，等待CI专用容器结果。
- 再次fetch确认main仍d86c79493f2993375b3d8f0ca7e33e764593f86f，工作仅七个明确文件；将非强推快进中国main触发既有CI，不发布美国、不改数据库结构/生产配置或发送真实客户消息。推送后另验CI和实际线上revision。

## CI及线上核实

- 源码b8a5b3e9848e66ffafeb46d9eed1cc4ccf37b2a3已推送功能分支并非强推快进main。CI：https://github.com/tangwu88/saydianserver/actions/runs/46569890559；实际verify、auto-deploy / resolve、auto-deploy / deploy均success，美国按中国范围skipped。
- 云端Typecheck, test and build及Isolated support first-inquiry auto reply on PostgreSQL均success。新增用例在原护栏允许的临时sayring_qa库中运行真实HTTP/事务/并发/SSE、首张图片、已授权AI任务保留、人工接管和启用不补发。其余历史客服数据库用例不在本次专项选择中，不声称全部实库重跑。
- 独立GET https://app.saydian.cn/global/health/ready返回ready、database=ok、revision=b8a5b3e9848e66ffafeb46d9eed1cc4ccf37b2a3。实际/admin/assets/OnlineSupportView-CGoYQoir.js请求200且包含autoReplyEnabled，核实后台配置代码已部署。
- 生产开关未代管理员启用，未代填/保存实际配置，未发送真实客户消息。用户需要刷新后台，进入在线客服→客服与常见问题设置，填写中文文案、按需英文、打开首次咨询开关并保存；已有App即可展示，真实客服账号保存及客户咨询仍由本人验收。
- 本补充仅部署证据，源码/制品未变，沿用本轮完整门禁；fetch确认main为上述源码版本，证据只提交功能分支，不为日志再次发布。没有修改原工作区或其他同事改动。

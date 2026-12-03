# 安卓市场与兑换卡售后联动、作废记录发布

用户要求补齐作废记录并一并同步线上。原gift树188c6b9、安卓市场37beba0/380a742均保留；status/remote/fetch后origin/main与双线上readiness为0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5，创建独立codex/gift-market-release-20261203工作树并顺序合入三份已验收功能，未覆盖原工作区未提交文件。已读AGENTS、handoff、最新两份实施记录、统一生产手册及发布脚本。main被其他工作树占用，Start/Publish-Change要求main，采用等价显式文件、实施日志、串行检查、二次fetch及PR门禁流程；用户已授权上线，不再次请求部署确认。

## 本轮调整

- 原先已有手动GIFT_CARD_VOID和自动GIFT_ERP_VOID审计。本轮在「商城→礼品兑换」增加独立「作废记录」页签，统一只读展示两类记录，可按卡号、原订单号、ERP内部订单号、售后单号和来源筛选，含作废时间、原因、操作人及前状态。不重写或补造历史，不新增删除接口。
- 自动审计与卡片状态在同一事务提交，补明确中文原因；重复ERP版本不重复作废或写审计。管理员显示名只读取id/username/displayName，密码与原始ERP收件信息不返回。权限沿用超级管理员及no-store。
- 继续采用售后申请冻结、确认收货(good_status=SELLER_RECEIVED)作废、未收货撤销/驳回解除本单冻结；多售后、并发兑换、幂等/旧版本和已兑换订单保留不变。功能部署默认关闭，不以发布动作擅自启用监听或更改维护开关。聚水潭和官网均不写入。
- 同批包含每App独立安卓应用市场列表、按钮位于市场下方及「在线下载安装」文案。国际App的本站兼容下载页同源更新，独立美国站不在此次部署范围内。
- 无schema或迁移变化。CI补只读Python诊断单测，原隔离gift_test门禁执行新增并发、事务回滚和作废日志实库断言，必须通过后再发布。

## 验证与发布

结果后续记录。前期一次路径含空格未正确引用的rg读取误扫其他目录，未修改那些文件；后续使用精确带引号路径。GitHub根路径API尾斜线请求404，改用具体actions/pulls资源读取成功。所有生产样本、发布凭据和构建产物均留在ignored artifacts，不进入Git。

本轮串行检查：pnpm api:docs:check（687接口）、pnpm tools:test（60部署/工具+62H5流程+38契约）、pnpm typecheck、pnpm test、pnpm build及git diff --check均通过。contracts151、domain33、API1770、Worker194、后台361、下载47等；本地API136/Worker9实库用例跳过，仍待CI执行。Python只读诊断3项通过。首轮部署脚本测试因Windows缺少jq/Bash路径失败，使用既有artifacts/toolchain/jq.exe及进程级Git Bash PATH后通过；未改部署源码或机器配置。Prettier首轮无法解析模板内类型断言，移到script状态标签映射后格式化通过。

Edge1440/390合成浏览器验收：售后设置保存确认与回读、日志、独立作废记录与卡号查询、非超管页签隐藏、无页面异常；截图/脚本仅在ignored artifacts。未写入真实卡片、未启用监听。发布前fetch确认origin/main仍0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5。待PR实库CI及镜像验收后合并中国站发布。

PR77首轮CI 47094624771在隔离gift实库检查失败：两项新增用例发现pg_advisory_xact_lock返回void，Prisma$queryRaw不能反序列化。线上尚未切换。三个新增锁（case/config/cursor）改用仓库现有SELECT 1 FROM锁函数形式，返回整数且保留事务级锁语义；补实库配置锁保存审计及作废记录JSON筛选验收，未跳过或放宽失败断言。集成安卓下载8种桌面/手机路由布局、链接顺序及安装按钮位置浏览器验收通过。

锁修正后再次串行api:docs:check、tools:test（60+62+38）、typecheck、test、build全部成功；API1770通过/137实库跳过，新实库断言须CI运行。git diff --check通过，前次模板/工具环境失败已修正。准备再次提交PR77。

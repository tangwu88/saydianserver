# 2026-12-23 国内版关爱邀请和商品分享标题

## 范围

从中国站服务端 origin/main 的 c45f6cf 建立 codex/saydian-cn-sharing-20261223。已复核交接文档、12 月 11 日的两版分享记录及 12 月 23 日心血管试用次数记录。保留独立会话期限分支 2f92a3e，未将该分支合并到本次变更。发布前需核对目标基线包含线上已启用的登录期限配置。

- 14:57–14:58，在 commerce.module.ts 注册国内商品分享控制器，复用 ring-product-share.controller.ts 读取已发布商品。新增 GET /global/saydian-cn/ring/product/:id，仅使用公开 UUID。正常页面提供商品名、国内品牌、网页标题和聊天预览，点击或脚本跳转均指向原商城同一商品。编号错误或下架显示带标题的 404 和商城入口。保留原 Say Ring 地址及语言。
- ring-contract.ts 仅为中国站、匹配产品和版本的客户端声明 productSharePage。旧客户端、旧后端仍可使用原商城片段地址。不依赖健康分享开关，不改变授权、订单、固件、推送和数据库。tools/api-notes.mjs、docs/api-catalog.json、docs/api-reference.md 及生成的 contracts 目录同步更新。
- 14:57–15:07，ring-web.controller.ts 在有效的国内关爱预览返回后，在标题及正文显示邀请人、截止时间和共享选择说明。缺失、已撤回和过期的邀请不显示代码或打开入口，临时失败可重试。浏览器读到的静态邀请标题保持通用。报告原有的个人化网页标题继续保留，Open Graph、Twitter 和 description 仅用固定分类与文案。访问凭据仍只在片段和受控请求正文里。调整窄屏换行、复制和打开按钮。未增加第三方请求。
- cn-ring-product.test.ts、ring-share-pages.test.ts 覆盖身份隔离、无效入口、网络恢复、标题、转义、站点及上下架。复用已有中国站反向代理路径，未修改网关。

## 验证

- 14:54，独立工作树离线依赖安装和 pnpm db:generate 通过。已使用本机 Node 24、独立非符号链接临时目录。14:57 首次 pnpm typecheck 通过，接口检查指出缺少 CnProductShareController.page 说明。补登记后 pnpm api:docs 生成，698 条接口校验通过。14:58 分享专项 20 项通过。
- 14:58–14:59，串行 pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check 通过。pnpm tools:test 第一次在临时 Git 工作流处因 PATH 找不到 pwsh 而失败。15:01–15:02 使用本机 PowerShell 7.6.6 重新运行，工具、商城流程、H5 契约分别 62、62、38 项通过，node --test deploy/scripts/*.test.mjs 共 46 项通过。工具的 Git 推送仅写入测试所建的本地临时仓库。
- 15:04 在回环地址建立专用 PostgreSQL 16。初次 pnpm db:deploy 因未创建 ringlab 空库停止，建库后迁移通过。RUN_RING_EXPERIENCE_DATABASE_TESTS=1 单独运行 ring-experience.database.test.ts 共 11 项通过，含跨产品隔离、接受、撤回、回应及无真实推送。测试服务只使用临时配置和合成数据。
- 15:06、15:09 两轮 Chrome 无头浏览器通过。使用本机编译的真实 API、隔离数据库和 360 像素宽的微信环境模拟，检查五种报告、有效及撤销的邀请、回应入口、过期报告、有效及下架的商品。校验静态卡片标题、打开后的动态标题、到期提示、窄屏宽度和脚本错误。商品跳转只验证目标地址，最终商城落点为本地占位页。未给真实联系人发送消息，未测试微信客户端缓存、收件卡片以及下单。
- 15:07–15:09，排版调整后重跑 typecheck、test、build、api:docs:check 和隔离库专项均通过。默认 API 测试 1847 项通过、143 项按环境跳过，Worker 215 项通过、10 项跳过。包含商城 223 项在内的其他套件通过。构建存在已有的样式依赖及代码块大小提示。Git 差异检查通过。测试服务及临时数据库均已停止。

本次只在本地开发分支提交，未推送、部署、变更生产数据或触发自动发布。客户端在功能声明缺失时沿用旧商城链接。

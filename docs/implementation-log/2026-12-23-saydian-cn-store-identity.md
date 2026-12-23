# 赛电SayDian 国内版下载与分享标识

## 核实与更改

- 2026-12-23 15:29–15:38（北京时间）。核对 App Store Connect 香港赛电账号已可分发的「赛电SayDian」，副标题「智能手表与戒指的活动和睡眠记录」，简体中文，健康健美，套装 cc.saidian.app.cn，Apple ID 6838541795，SKU SAYDIAN-CN-IOS-HK-20261124，版本 1.0.1（1105）。
- 公开的国内版更新接口仍返回空套装、Say Ring 1.0.17（1363）和 6816549943。packages/contracts/src/download.ts 集中定义国内版标识，仅在读取确认过的错误行时恢复正确下载，兼容旧待审空套装。更新的有效发布信息照常生效。未写生产库。
- support.service、global-download-manifest、后台 global-download-setting 和 ResourceView 同步校验套装与苹果链接。ring-web 和 ring-product-share 复用同一标识。保留原 App 的独立路由、TestFlight 类型、其他平台和站点的配置。和关爱、商品、报告 H5 以及 365 天会话一起进入 #85，仅面向中国站。
- 回归用例在 global-download-setting.test、support-app-update.test、ring-share-pages.test。没有迁移、定时任务或开关变化。

## 本地验证

- 串行 pnpm api:docs:check、typecheck、test、build、tools:test、部署脚本 Node 与 Python 用例通过。API 1853 项通过、143 项按环境跳过，管理端 374 项通过，Worker 215 项通过、10 项跳过。最后的生成差异检查首次因新维护的 contracts 源文件未暂存而退出，显式暂存后 git diff --exit-code -- packages/contracts 及 git diff --cached --check 通过。
- 隔离 PostgreSQL 16 关爱集成 11 项、本地 Chrome 关爱邀请与报告、商品页面复测通过。短令牌 15 分钟，国内版新会话 365 天，国际版 30 天，轮换保持原会话截止时间。旧会话不追溯延长。
- 以线上三个产品的只读响应回放编译后的解析器。国内版 iOS 结果为 https://apps.apple.com/cn/app/id6838541795，国内版安卓、鸿蒙和另外两个产品的三个平台内容逐项一致。
- 前序 #84 尚在恢复发布。生产结果待核对实际版本、更新响应和 15 Pro Max 的微信收件及网页标题。仅发送公开商品和一次性关爱邀请至本人的文件传输助手。

## 15:42–15:46 关联域与 iPhone 邀请

- 中国站 AASA 缺少香港团队的正式应用。核对本地苹果描述文件，正式标识为 K7ZJM2BFP5.cc.saidian.app.cn。universal-links.controller 和对应测试仅增加国内版邀请、回应两条路径，保留旧应用与 Say Ring 的关联及原微信回调。没有新增通配、调试包、付款或登录回调授权。
- 已上架 1105 不支持从这里唤起关爱邀请。ring-web.controller 与 cn-ring-product.test 调整国内版 iPhone 邀请，采用复制邀请码并说明目标版本，去掉指向当前页面的循环链接。其他平台行为保持。仅服务端关联无法使旧版 App 获得新能力。
- 重新验证 pnpm api:docs:check、typecheck、test、build、tools:test、Node 和 Python 部署脚本、生成差异和 Git 空白检查通过。隔离 PostgreSQL 16 再次通过 11 项测试。本地 Chrome 以 iPhone 微信环境验证页面标题、复制按钮可见、错误唤起链接隐藏、AASA 两条精确路径，邀请失效、各类报告与商品状态通过。未使用生产用户数据。

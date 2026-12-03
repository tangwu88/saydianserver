# 安卓下载页应用市场列表

用户要求每个 App 的安卓下载区域支持多个后台配置的市场名称及跳转链接。从原工作区 `E:\saydian h5` 的 `codex/local-sync-20261130` / `4b0372c016b48bdde607c10151340767fd3f6120` 检查 status、remote、fetch；原有脏文件完整保留，未执行 merge/reset。fetch 后主线为 `0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5`，新建独立工作树 `E:\saydian-android-markets-20261203` / `codex/android-markets-20261203`。Start-Change 要求 main，故采用等价独立检查；已读 AGENTS、handoff 和最近心血管、客服自动回复记录。

## 实现

- 共享 DownloadManifest v1 的 Android release 增加可选 `markets:[{name,url}]`，最多 20 项。名称 trim 后 1–40 字符，地址最多 500 字符，必须 HTTPS、不含账号密码、规范化后不得重复。缺字段时旧清单结果不变，iOS/HarmonyOS 不接受此列表。
- 后台「客服与更新」每个 App 的 Android 编辑区均提供添加、修改、删除、上移、下移。复用各自 app_update / cn_app_update / global_app_update / say_ring_app_update 设置，不改变产品身份或原安装包。保存及重新打开均保留列表顺序，待开放也保留草稿列表但前台隐藏。
- download-web 共用页面按当前产品只显示该产品的市场，普通直包下载继续保留。空配置和待开放不展示市场区。使用 textContent 创建名称，HTTPS 外链以 noopener noreferrer 打开。国际 App 的本站兼容页支持此字段；导航指向的 us.saydian.com 为独立站点，本轮不修改外部站点或生产配置。
- 不涉及迁移、账号、APK、第三方服务或真实市场地址的写入。接口说明同步机器生成目录；不得把本地通过当作已上线。

## 检查及修复

- `pnpm install --offline --frozen-lockfile`、`pnpm db:generate` 成功，未变更锁文件。
- 首轮专项：contracts 137、下载页 47、后台编辑 20 项全部通过。后续补充各产品公开服务读回及后台各 App 保存/重开回归。
- 首轮 typecheck 发现新增 markets 空数组使 Object.fromEntries 草稿类型推断为 never[]；明确复用编辑器数组类型后全仓 typecheck 通过。随后全仓 test/build 通过。本地未配置 PG 的实库用例被原有门禁跳过，不将其计作通过。
- 首轮 tools:test 通过其他工具门禁，但 registry-login 三项因宿主 PATH 没有 bash 失败；修正当前测试进程的 Git Bash PATH 后重跑，未修改生产脚本。接口文档首轮字符串替换未命中，已显式修正 notes 并重新生成目录。
- 浏览器脚本首轮遇到 Windows ESM 绝对路径必须使用 file URL，修正仅预览脚本后通过。初次截图的本地预览漏映射品牌图片，补齐测试资源映射并重拍；源码品牌资源未修改。

## 最终结果

- 串行全仓 `pnpm typecheck`、`pnpm test`、`pnpm build` 通过；API 1764、Worker 176、后台 361、下载页 47、contracts 137 等测试通过。API 134 / Worker 9 个需本地 PG 的既有用例跳过。API 683 条目录生成、`pnpm api:docs:check` 通过；生成目录后再次构建 contracts 通过。
- 修正当前进程 Git Bash PATH 后 `pnpm tools:test` 全部通过：工具/部署脚本 60、H5 流程 62、H5 契约 38，无失败。`git diff --check` 通过。
- Edge 无头浏览器在 390/1440 宽度逐一验证 `/down2`、`/down`、`/down/international`、`/down/legacy`，三个合成市场名称、地址、顺序及外链属性正确，无横向溢出、页面异常。后台独立组件以合成数据验证添加、编辑、上移、删除及重开，手机/桌面截图均检查。未以合成浏览器回执冒充真实数据库写入或真实应用市场上架验收。
- 私有本地证据：ignored `artifacts/android-markets-browser-receipt.json` 及 `artifacts/markets-*.png`，各检查 `android-markets-*.log`；没有提交构建产物、合成预览脚本或市场真实配置。
- 提交前二次 fetch 成功，HEAD/origin/main 仍为 `0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5`。原工作区所有脏文件保持原状。仅提交本轮显式文件及本日志到独立功能分支，不推 main、不触发部署；线上发布与管理员填写真实市场链接均未执行。

## 下载按钮位置调整

用户看过模拟页后要求将 Android 下载按钮移至应用市场板块下方，并将文字改为「在线下载安装」。本次从功能提交 `37beba00d2bd8bb371098d19fff21030945e94e2` 继续，工作区干净；status/remote/fetch 后 origin/main 仍为 `0b8ae18de9d1807bcc492bcf90fb5dc9280f4ea5`，不合并或覆盖原工作树。仅调整 download-web 的 index.html、main.ts、styles.css 及本日志，保持原链接及其他平台行为。存在市场列表时按钮与列表间隔 16px；没有列表时按钮仍正常显示。串行检查及浏览器验收结果随后补充，未发布。

本次串行 `pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm api:docs:check`、`pnpm tools:test` 和 `git diff --check` 均通过；实库未配置的跳过范围同前。Edge 在四种页面 390/1440 宽度重新验收，直接断言按钮文字与按钮位于市场板块下方，8 种布局通过；手机和桌面截图已更新，新增 Android 卡片局部截图。证据为 ignored `android-markets-layout-*.log` 与 `artifacts/markets-390-android-card.png` 等，仅使用合成配置；尚未上线。

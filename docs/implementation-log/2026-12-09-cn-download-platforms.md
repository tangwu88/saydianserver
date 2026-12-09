# 中文版下载支持 iOS 和鸿蒙

用户要求「赛电健康（简体中文版）」cn_app_update后台与Say Ring一样配置iOS/鸿蒙。已读AGENTS、handoff及最近心血管/售后记录，检查status/remote/fetch后origin/main=d300d5ec51ba54a2a578e15ba1b915a8a95c35f2；原E:/saydian h5有未提交改动且非main，完整保留。从远端新建codex/cn-download-platforms-20261209隔离工作树，采用Start-Change(main限定)等价流程，不强推或覆盖。

原限制分布在ResourceView只显示Android、cnDownloadEditorToManifest强制其余平台coming_soon并重置版本/地址、API manifest拒绝发布、包上传只许安卓和下载页拒绝配置。本轮统一解除：同一通用三平台表单；iOS App Store/TestFlight及等待审核；HarmonyOS HAP分片上传/市场HTTPS地址、独立版本/构建号；安卓配置与应用市场保留。旧空白待开放平台仅以安卓版本补齐缺省字段，显式填写的版本/状态/地址不再覆盖。保持原中文版包标识（iOS历史空值为兼容metadata，不猜测实际Bundle ID）、product和独立包名前缀校验，不复制Say Ring实际下载地址。

无schema/迁移，不写生产下载配置或真实安装包。不影响已有App配置、监听或维护开关。下载页原有三端组件与未知/待开放回退保持，配置为available后才提供链接。

## 验证

新增编辑器AppStore/TestFlight+HAP保存回读/独立版本/待审核、API三端manifest及跨产品拒绝、中文版HAP完整分片上传与会话隔离、下载页同时显示三平台回归。专项后台19、API37、下载48项均通过。首轮离线安装缺少@alicloud/credentials元信息，改frozen联网安装成功，未改lockfile；初轮typecheck发现新增夹具联合类型未收窄destination，修正测试对象显式字段后继续根级检查。几个rg路径通配符及不存在文件读取失败，后续以明确文件定位，没有据此修改无关代码。

待记录串行全量检查、浏览器和提交结果。用户本轮要求实现配置，尚未将本轮推main触发自动发布；不把本地完成写成线上生效。

## 本地最终验收

根级串行api:docs:check（687接口）、tools:test（60工具/部署+62流程+38契约）、typecheck、test、build及git diff --check全部通过。后台364、API1778/139依赖实库跳过、下载48、contracts152、健康域58、Worker203/9依赖实库跳过等；新功能不涉及数据库结构，没有本地PG验收冒充。专项37/API、19编辑器及下载48项全部成功。

实际打包后台Edge1440/390合成验收通过：cn_app_update显示Android/iPhone/HarmonyOS三栏，iOS TestFlight和鸿蒙市场链接通过PATCH保存并重新打开保持，安卓文件/市场列表原样保留，页面无异常。HAP完整分片上传、产品前缀及跨会话拒绝由专项测试验证；没有真实对象存储/应用市场安装验收。截图和脚本仅在ignored artifacts。首次Playwright点击隐藏select input被遮挡、再遇重复options/过渡元素，改用可见选择框键盘操作并等待弹窗过渡完成后成功；未据测试定位问题修改产品代码。

准备显式文件提交于独立功能分支，原本地改动保持。未改线上配置，未填真实iOS链接、鸿蒙包，也未合并main触发部署；如后续上线须继续核对CI与线上精确版本。

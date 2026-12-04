# 全部聚水潭店铺售后监听

用户明确选择监听全部聚水潭店铺，并要求重新打开SSH由其私下输入密码。已读AGENTS、handoff、12-03两份售后及发布记录，status/remote/fetch确认origin/main与线上版本557007564df1b7513dce8f9644c2055a18982511。原工作树及记录完整保留；从该main新建codex/gift-allshops-20261204。Start-Change限定main且被别处占用，采用隔离工作树等价检查。

只读核对线上配置不存在、游标不存在、集成CONFIGURED，现有业务及Worker开关允许运行，未修改这些开关。官方38/9与34/8快照确认shop_id可选、线下shop_id=0须is_offline_shop=true；4日仅以现有加密凭据调用shops/query和refund/single/query只读接口。实测51个已启用店铺含0线下店铺，超过原指定模式20个上限；不带shop_id的售后查询实际返回不同线上店铺。线下无单返回datas:null、data_count:0、has_next:false。真实店铺编号/接口收据仅在ignored artifacts，不提交凭据或业务原始响应。

新增allShops可选布尔值，省略仍为原指定范围；全部模式不依赖固定列表，覆盖新增店铺。Worker独立线上/线下×未归档/归档四游标，线下售后重读与原出库都传线下标识，仍逐条验证店铺/订单/SKU/SN。仅明确空页三字段组合可把null转空列表，其余异常不推进。保持启用起始时刻过滤、不回填历史、多来源冻结、收货作废及审计事务不变。已有游标的全部范围不能缩小，可以暂停；指定范围可扩大为全部且保留起始时间。顺便纠正ERP证据status键覆盖审计卡状态的问题，改为erpStatus，日志status保留真实卡状态。

接口配置契约、后台监听范围单选与文案同步更新；无schema/migration。运行前保持监听未启用，发布成功后才配置allShops=true并回读Worker游标/错误结果。

初次本地SSH检查把inspect当作Node调试命令导致exit9，改用gift_前缀；第一次操作器返回编号无效保护退出，未写配置。通过仅本项目Worker容器、限时操作会话继续读取投影字段确认线下0及店铺数量。一次含长内嵌代码的本地启动命令被工具策略拦截，未执行；拆为可审阅本地ignored脚本后正常打开。两次读取误用不存在路径/工作树相对路径，改为rg定位的docker/worker.Dockerfile及操作器绝对路径。密码仅由用户在SSH终端输入，未记录或存储。

## 验证与上线

待记录本地串行检查、CI、线上精确版本与全部监听启用回执。

本地串行api:docs:check(687接口)、tools:test(60+62+38)、typecheck、test、build和git diff --check全部通过。contracts152、Worker198、API1771、后台361等；API137/Worker9依赖实库仍本地跳过，由CI执行既有隔离gift实库与升级门禁。专项Worker22/API7项通过。Edge1440/390合成后台验证全部范围单选、启用确认、保存allShops=true/空指定列表与回读、日志/作废记录和角色边界通过，未写真实卡。

因前次GHCR常规拉取曾达到60分钟上限，此次计划使用同一已验收CI的原始镜像导出/HTTPS导入，再手动调用CN offline_images发布；合并提交使用两个既有地域跳过标记跳过自动地域切换，不修改仓库自动发布变量、原始镜像、网关或部署脚本，US不部署。原配置与生产维护开关保留。尚未启用监听。

## 最终验收

PR78 CI 47265116509成功，主线合并d29a168126dd675765b52444806d2ad63afa7bd1；主线CI 47268546995 verify成功，两个自动地域部署因明确标记跳过。Export runtime images 47270409349成功，原始artifact15810033501（373081310字节）；HTTPS校验导入47270829824成功。Deploy production 47275173020成功，预检pending=[]，无新迁移，原始镜像及备份就绪；部署脚本确认既有业务开关保留，US未切换。

线上/health/ready和/global/health/ready均ready并回读目标完整SHA。admin资源index-BPq1p-fO.js已包含allShops配置与作废记录接口。通过用户私下登录的操作会话，在现有Worker环境中读取相同加密集成凭据，重新只读发现51个已启用店铺；不再把51个编号塞入20个指定列表，事务锁及乐观时间戳核对后保存enabled=true、allShops=true、shopIds=[]，startAt=2026-12-04T05:40:57.887Z（北京时间13:40:57），并同事务新增SYSTEM/GIFT_ERP_CONFIG授权说明审计。没有更改维护、Worker、供应商配置或旧数据。

正式启用后回读：Worker允许执行、写维护未开启、目标revision正确，turn=5且all_false/all_true/offline_false/offline_true四个持久游标均已产生，lastError为空。首次核验4条待人工核对，均因「唯一码备注不是完整兑换卡号」；实际审计为配置1条/人工核对5条，未将这些不明卡号记录猜测冻结或作废。不是拿生产卡做测试，后续实际售后按授权配置持续监听。真实订单/卡号/SN和原始业务数据未纳入本日志；仅聚合运行收据、受限操作器及CI原始日志留在ignored artifacts。SSH在发布等待期间断开，用户再次私下登录后完成启用；最终操作会话已发送stop正常退出，不存密码/令牌。

此最终记录为已上线同源码的文档补充提交，不改变生产代码或触发新部署；所有根级检查在同一业务源码上已成功，不重复运行无关测试。

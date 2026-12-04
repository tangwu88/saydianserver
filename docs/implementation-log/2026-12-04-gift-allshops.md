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

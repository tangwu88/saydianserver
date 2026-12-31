# API 逐路由目录

本文件由控制器和人工复核说明生成，共 **704 条 HTTP 路由**。这代表源码覆盖，不代表生产业务全部可用。

调用前先读 [接口调用手册](api-guide.md)；上线缺口见 [旧后台对接与缺陷清单](api-coverage.md)。

生成：`pnpm api:docs`；校验：`pnpm api:docs:check`。每次新增、删除或修改参数，须同步 tools/api-notes.mjs。

## 健康检查（2）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `GET /health/live` | 进程存活 | public | 无请求体 | {status,service,revision} | 核心服务 |
| `GET /health/ready` | 数据库就绪 | public | 无请求体 | {status,database,revision}；失败 HTTP 503；不证明供应商可用 | 核心服务 |

## V1 兼容接口（70）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `GET /api/v1/pages` | 旧版商城首页结构 | public | query:code?；code 可选 | {code,items}；swiper/tabs 商品结构 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/product/product/view` | 旧版商品详情 | public | query:id；id=首页返回的数字商品 ID | LegacyProduct（数字 SKU、价格元、库存） | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/member/order/index` | 旧版订单列表 | member | query:synthesize_status?；synthesize_status=0待付/1待发/2待收/3完成/4取消/-1售后/-3退款，可选 | LegacyOrder[]；read_only 标明历史订单 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/member/order/view` | 旧版订单详情 | member | query:id；id=数字订单 ID | LegacyOrder | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/order/order/preview` | 旧版下单预览 | member | query:*；Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key；GET 查询参数 | {address,products,...金额} | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/order/order/create` | 旧版创建订单 | member | header:idempotency-key?；Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key | LegacyOrder；响应不是支付成功 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/order/order/create-batch` | 旧版多商品单订单 | member | header:idempotency-key?；Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key | 单个 LegacyOrder，非逐商品拆单 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/member/order/take-delivery` | 旧版确认收货 | member | 表单 id=数字订单 ID | 确认结果；历史订单拒绝 409 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/member/order-product/refund-apply` | 旧版申请售后 | member | 表单 id=数字订单项ID，type、reason 等按商城约定 | 售后结果 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/member/order-product-express/details` | 旧版物流详情 | member | query:order_id；order_id=数字订单ID | {data:物流轨迹数组} | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/inv-shop/v1/member/cart-item/index` | 旧App购物车列表 | member | 无请求体 | 数组：整数id/cart_item_id/sku_id/product_id、num/quantity、元单位price、available | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/member/cart-item/create` | 旧App加入购物车 | member | multipart sku_id、num正整数；同会员SKU原子累加 | 剩余购物车旧结构数组 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/member/cart-item/update-num` | 旧App修改购物车数量 | member | multipart sku_id、num正整数；只更新当前会员已存在项 | 购物车旧结构数组 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/inv-shop/v1/member/cart-item/delete-ids` | 旧App批量删除购物车 | member | multipart sku_ids=SKU整数ID逗号串；限定当前会员 | 剩余购物车旧结构数组 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/v1/member/address` | 旧版地址列表 | member | 无请求体 | LegacyAddress[] | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/v1/member/address/:id` | 旧版地址详情 | member | path:id；id=数字地址 ID | LegacyAddress | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/v1/member/address` | 旧版新增地址 | member | Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | LegacyAddress | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `PUT /api/v1/member/address/:id` | 旧版更新地址 | member | path:id；Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | LegacyAddress | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `DELETE /api/v1/member/address/:id` | 旧版删除地址 | member | path:id；id=数字地址 ID | 删除结果 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/v1/pay` | 旧版生成支付参数 | member | multipart pay_type=1微信/2支付宝（兼容100/101）、trade_type=app、order_group=order、data=JSON字符串含order_id；不相信客户端金额 | {payment_no,channel,config}；订单状态以服务端回查为准 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/rf-article/article-cate/index` | 旧版文章分类 | public | query:pid?；pid=旧分类 ID/UUID | [{id,pid,title,name,sort}]；新增分类数字 ID 兼容缺口见缺陷清单 | 核心服务 |
| `GET /api/rf-article/article/index` | 旧版文章列表 | public | query:cate_id?，query:page?；cate_id=旧分类 ID/UUID；page 默认 1，每页 20 | LegacyArticle[]；新增文章 ID 兼容缺口见缺陷清单 | 核心服务 |
| `GET /api/rf-article/article/view` | 旧版文章详情 | public | query:id；id=迁移旧文章 ID/UUID | LegacyArticle | 核心服务 |
| `GET /api/rf-article/article-single/view` | 旧版单页文章/协议 | public | query:id；id=原单页文章 ID；当前查询 Article，尚未映射 LegalDocument | LegacyArticle；协议映射缺口见缺陷清单 | 核心服务 |
| `GET /api/rf-article/chat/index` | 旧版 AI 历史 | member | query:session_id?；session_id 可选 | [{id,session_id,role,message,content,created_at}] | 核心服务 |
| `POST /api/rf-article/chat/create` | 旧版 AI 提问 | member | JSON/表单 message、session_id? | {id,session_id,role,message,content,created_at} | AI 供应商 |
| `POST /api/v1/file/images` | 旧版上传头像 | member | file:file；multipart file，JPEG/PNG/WebP，最大 10 MiB | {id,url,path,...}；path 与 url 相同 | 对象存储 |
| `GET /api/v1/member/member/my` | 旧版本人资料 | member | 无请求体 | LegacyProfile：数字 id、uuid、mobile、nickname、head_portrait 等 | 核心服务 |
| `POST /api/v1/member/member/save` | 旧版修改资料 | member | Profile：nickname、head_portrait/avatarUrl、sex/gender、birthday、height/heightCm、weight/weightKg；仅提交需修改字段 | LegacyProfile | 核心服务 |
| `GET /api/v1/member/member-mubiao/preview` | 旧版活动目标 | member | 无请求体 | {steps,juli,reliang} | 核心服务 |
| `POST /api/v1/member/member-mubiao` | 旧版保存目标 | member | 表单 steps、juli(米)、reliang(kcal) | 规范目标对象；以重新读取为准 | 核心服务 |
| `POST /api/v1/member/health-records/batch` | 旧前缀批量健康同步 | member | HealthBatch：JSON {records:[...]}，1–200 条；Idempotency-Key 8–160 字符必填；source可选origin/measurementSource/rawVersion原样独立存储；版本化日汇总另带aggregation:{kind:daily_summary,localDate:YYYY-MM-DD}和source.deviceId；详细记录结构见调用手册；V1 缺少幂等头时使用请求摘要 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 核心服务 |
| `GET /api/v1/member/health-warning/preview` | 旧App预警开关与阈值 | member | 无请求体 | heart_auto/heart_num/blood_pressure_auto/blood_glucose_auto/body_temperature_auto；不提供诊断 | 核心服务 |
| `POST /api/v1/member/health-warning` | 保存旧App预警配置 | member | multipart旧开关与heart_num；保留未暴露的阈值和共享配置；未配置阈值不得开启 | 旧预警配置 | 核心服务 |
| `POST /api/v1/member/feedback` | 旧App意见反馈 | member | multipart type/content/contact/attachments；附件需本人所有 | {id,status} | 核心服务 |
| `POST /api/v1/member/jrjk` | 旧版当日活动快照 | member | {steps_num,reliang_num,juli_num}；无采集日期，仅作接收当日快照，不能回填过去日期 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 核心服务 |
| `POST /api/v1/member/daily-date` | 旧版日健康同步 | member | JSON {dailyDate:[{date,heartReat?,pulseReat?,bloodPressure?,bloodOxygen?,...}]}；1–2000 行，展开后分批；见调用手册 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收；任意拒绝时业务 400，不伪报全部成功 | 核心服务 |
| `GET /api/v1/member/daily-date/preview` | 旧版健康预览 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | LegacyDaily[]；同一小时多条记录保留；最多 20000 条，超出要求缩小范围 | 核心服务 |
| `GET /api/v1/member/daily-date` | 小程序健康历史列表 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | LegacyDaily[]；按 30 条规范记录分页，无日期时查历史 | 核心服务 |
| `GET /api/v1/member/bloodcomposition` | 小程序血液成分历史 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | [{id,date,...指标}]，每页 30 条 | 核心服务 |
| `POST /api/v1/member/bodycomposition` | 旧版身体成分同步 | member | header:idempotency-key?；JSON {data:{date?,...指标标量}}；建议提供采集时间和 Idempotency-Key；无二者不能保证重试去重 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 核心服务 |
| `GET /api/v1/member/bodycomposition/preview` | 旧版身体成分预览 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | [{id,date,...指标}] | 核心服务 |
| `POST /api/v1/member/bloodcomposition` | 旧版血液成分同步 | member | header:idempotency-key?；JSON {data:{date?,...指标标量}}；建议提供采集时间和 Idempotency-Key；无二者不能保证重试去重 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 核心服务 |
| `GET /api/v1/member/bloodcomposition/preview` | 旧版血液成分预览 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | [{id,date,...指标}] | 核心服务 |
| `POST /api/v1/member/e-c-g` | 旧版 ECG 同步 | member | JSON {data:{date,sampleFrequency?,...摘要},totalArray:采样数组}；先压缩存储再写摘要 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 对象存储 |
| `GET /api/v1/member/e-c-g/preview` | 旧版 ECG 摘要历史 | member | query:*；date/day=YYYY-MM-DD 或时间戳；selectmember/selectMemberId=被关爱人的数字 ID（缺省自己）；page 从 1 开始；type 见调用手册 | [{id,date,...摘要,ecgArtifact?}]；波形下载尚未闭环 | 核心服务 |
| `GET /api/v1/member/bodycomposition/:id` | 小程序身体成分单条 | member | path:id；id=本人 clientRecordId 或 UUID | {id,date,...指标}；非本人 404 | 核心服务 |
| `GET /api/v1/member/care` | 旧版关爱关系 | member | 无请求体 | LegacyCare[]：数字关系及成员 ID、examine_status、setting | 核心服务 |
| `GET /api/v1/member/care/my` | 旧版已关爱成员 | member | 无请求体 | 本人发出的已生效 LegacyCare[] | 核心服务 |
| `POST /api/v1/member/care` | 旧版发出邀请 | member | {mobile} | 规范 CareRelationship；旧页面随后刷新列表获取数字 ID | 核心服务 |
| `POST /api/v1/member/care/save` | 旧版处理邀请 | member | {id:数字关系ID,examine_status:1接受/其他拒绝} | CareRelationship | 核心服务 |
| `GET /api/v1/member/care-setting/preview` | 旧版读取共享范围 | member | query:to_member_id；to_member_id=另一方数字成员 ID | {setting:JSON字符串}；值使用 heartReat/bloodPressure 等旧拼写 | 核心服务 |
| `POST /api/v1/member/care-setting` | 旧版保存共享范围 | member | {to_member_id,setting:数组或JSON字符串}；仅数据本人可修改；未知指标拒绝 | CareRelationship | 核心服务 |
| `GET /api/v1/member/care/preview` | 旧版关爱汇总 | member | query:*；id=数字关系 ID；date/day 可选 | {daily:LegacyDaily[],jrjk:{steps_num,juli_num,reliang_num}}；未授权指标不返回，未知 null | 核心服务 |
| `GET /api/v1/member/notify` | 旧版消息列表 | member | query:page?；page 默认 1，每页 30 | LegacyNotification[] | 核心服务 |
| `GET /api/v1/member/notify/unread-count` | 旧版消息未读数 | member | 无请求体 | {unread_count} | 核心服务 |
| `GET /api/v1/member/notify/statistics` | 旧版消息分类未读数 | member | 无请求体 | {announce_count,remind_count,unread_count} | 核心服务 |
| `GET /api/v1/member/notify/:id` | 旧版消息详情并标已读 | member | path:id；id=数字 ID/UUID/eventId | LegacyNotification；GET 有兼容副作用，不适合缓存或预取 | 核心服务 |
| `POST /api/v1/member/notify/:id/read` | 旧版标记已读 | member | path:id；id=数字 ID/UUID/eventId | 已读结果 | 核心服务 |
| `POST /api/v1/member/push-devices` | 旧版登记推送安装 | member | PushInstallation：installationId、platform、registrationId、appVersion、buildNumber；字段别名见调用手册 | 安装记录 | 推送供应商（登记可独立使用） |
| `DELETE /api/v1/member/push-devices/:installationId` | 旧版撤销安装 | member | path:installationId；installationId | 撤销结果 | 核心服务 |
| `POST /api/v1/member/account/delete` | 旧版提交注销 | member | 无请求体 | 注销任务 | 核心服务 |
| `GET /api/v1/site/version` | 旧App正式版本更新 | public | query:platform，query:v?；platform=android\|ios；v=当前构建号 | version/version_code/lowwer/force/status/android_type/android\|ios/sha256；无新版null；未配置404、坏配置503 | 后台legacy_app_update正式发布配置 |
| `POST /api/v1/site/login` | 旧版密码登录 | public | 表单 username/mobile、password | LegacySession | 核心服务 |
| `POST /api/v1/site/wechat-login` | 旧版 App 原生微信授权登录 | public | 表单 code、state、platform=android/ios/harmony、group=app、consent_accepted=1、consent_version；不接收 AppSecret | LegacySession | 微信开放平台移动应用 |
| `POST /api/v1/site/register` | 旧版注册 | public | 表单 mobile/username、password、nickname?、consent_version?、code?；无 code 路径的上线限制见缺陷清单 | LegacySession | 核心服务 |
| `POST /api/v1/site/sms-code` | 旧版短信验证码 | public | 表单 mobile、usage=register/reset/forgot/up-pwd/reset_password | 发送状态 | 短信供应商 |
| `POST /api/v1/site/up-pwd` | 旧版重置密码 | public | 表单 mobile、code、password | LegacySession | 短信供应商 |
| `POST /api/v1/site/refresh` | 旧版刷新 | public | 表单 refresh_token | LegacySession | 核心服务 |
| `POST /api/v1/site/logout` | 旧版退出 | member | 无请求体 | {logged_out:true} | 核心服务 |

## 商城 H5/小程序兼容接口（87）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/saidian-mall/v1/auth/password/login` | 商城App账号密码登录 | public | {mobile,password,referralCode?} | 原商城raw会话{token,refreshToken,expiresAt,user}；复用App账号验证 | 核心服务 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/authorize-url` | 公众号网页授权地址 | public | {returnTo,codeChallenge:SHA256十六进制,referralCode?,partnerCode?,partnerNoticeVersion?,consentVersion?,locale?}；国际版校验当前协议 | {authorizeUrl,state,expiresIn}；一次状态与固定同源回调 | 独立公众号配置；国际H5开关；不复用小程序身份 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/login` | 兑换公众号授权码 | public | {code,state,codeVerifier,consentVersion,locale?} | global 已关联已验证手机号返回 raw 会话；仅已验证邮箱仍返回手机号登记票据。临时开关开启时可续登原微信的未验证手机登记账号 | 微信公众号；当前已审核协议；身份冲突不合并资产，临时会话不能用于 App/交易 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/bind-mobile` | 验证手机号并绑定公众号身份 | public | {bindTicket,mobile,code,consentVersion}；短信usage=bind_mobile | raw会话、requiresMobileBinding=false、returnTo | 短信+appId/OpenID范围身份 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/bind-account` | 国际H5绑定已验证账号 | public | {bindTicket,identifier,password,consentVersion,locale?}；邮箱或E.164手机号 | 已验证手机返回 raw 会话；仅验证邮箱返回后续手机登记票据；不合并资产或修改账号密码 | 仅global；已验证会员原密码；公众号独立配置和当前协议 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/binding-code` | 国际H5申请身份绑定验证码 | public | {bindTicket,channel:email/sms,identifier,locale?} | {challengeId,expiresIn,retryAfter,maskedIdentifier}；无验证码回显 | 仅global；独立wechat_bind用途；邮件/短信真实渠道，未配置拒绝发送 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/bind-code` | 国际H5核验并绑定公众号 | public | {bindTicket,challengeId,code,password,consentVersion,locale?,product?,nickname?,ageConfirmed?}；Say Ring新会员必须product=say-ring且ageConfirmed=true，不收集出生日期 | raw会员会话和站内returnTo；Say Ring缺少年龄确认返回400 minimum_age_confirmation_required；票据与验证码同事务一次消费 | 仅global；账号冲突不合并；已有未验证账号需原密码与OTP双证明 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/phone-code` | 微信授权后申请手机号登记凭证 | public | {bindTicket,identifier:E.164手机号,locale?,expectedMode?:test}；自动申请临时凭证必须传expectedMode=test | {challengeId,expiresIn,retryAfter,maskedIdentifier,mode:test/sms,sent,verificationRequired}；test不发短信、不返回已发送提示；expectedMode不符在发送前拒绝 | 仅global；临时模式需独立显式开关；test用途不被注册/重置/原验证码绑定端点接受 |
| `POST /api/saidian-mall/v1/auth/wechat/h5/bind-phone` | 微信手机号登记或核验后登录 | public | {bindTicket,challengeId,code:6位数字,consentVersion,locale?,product?,ageConfirmed?}；Say Ring新会员必须product=say-ring且ageConfirmed=true，不收集出生日期 | raw会话；Say Ring缺少年龄确认返回400 minimum_age_confirmation_required；user含phoneTestMode/phoneVerified/phoneVerificationStatus。正式短信验证码即为手机号凭证，不再要求旧账号密码；临时模式不验证手机号，仅原微信账号或未占用号码新建，冲突不合并 | test会话只准账号读取/退出/H5刷新，关闭开关即失效；正式短信才可标记手机号已验证 |
| `GET /api/saidian-mall/v1/auth/wechat/h5/account` | 读取H5当前会员安全资料 | member | Authorization: Bearer会员令牌 | raw安全会员资料；手机号掩码和真实核验状态；不返回其他会员或微信OpenID | 临时phone-test令牌只在此读接口/退出被接受；不能用于App、交易、健康或后台 |
| `GET /api/saidian-mall/v1/storefront/capabilities` | 商城公开能力与维护状态 | public | query:locale?，query:product?，query:client?；client=mini 可选，省略为H5；locale/product可选 | 登录、支付、积分和维护状态；mini只返回wechat_mini支付和login.wechatMini；不返回密钥 | 小程序独立配置、支付开关、登录与支付AppID一致及维护/出站门禁共同决定就绪；H5与App渠道不变；就绪不代表真实供应商验收 |
| `POST /api/saidian-mall/v1/storefront/mini-share` | 小程序分享码或链接 | public | {page:home\|product,productId?:UUID,referral?:1-64位字母数字下划线横线,envVersion?:release\|trial\|develop,kind:code\|link}；仅固定商城页面，商品须已上架 | code返回PNG/JPEG data URL；link返回微信HTTPS URL Link；不返回AppSecret或access_token，不回退H5二维码 | 商城微信小程序已配置、微信页面已上传；公开接口按IP限流，缓存最多64项/10分钟 |
| `GET /api/saidian-mall/v1/payments/:id` | 查询本人支付状态 | member | path:id；id=支付单UUID | raw支付记录；只有服务端确认成功才算付款完成 | 核心服务 |
| `POST /api/saidian-mall/v1/auth/sms/request` | 商城短信登录验证码 | public | {mobile,usage?:login\|bind_mobile} | 发送状态；只有非生产ALLOW_TEST_OTP显式启用时返回开发验证码 | 短信供应商或隔离开发测试 |
| `POST /api/saidian-mall/v1/auth/sms/login` | 商城短信登录 | public | {mobile,code,consentVersion,referralCode?} | 商城兼容会话；会员身份与主系统统一 | 短信供应商 |
| `POST /api/saidian-mall/v1/auth/code/request` | 商城统一登录验证码 | public | {channel:sms\|email,identifier,locale?} | 手机号走国内sms集成（支持阿里云直连），邮箱与国际手机号返回一次性challengeId；不返回正式验证码 | 通道真实配置、频率限制和维护门禁 |
| `POST /api/saidian-mall/v1/auth/code/login` | 商城手机号或邮箱验证码登录 | public | {channel:sms\|email,identifier,code,challengeId?,consentVersion,locale?,product?,authFlow?,ageConfirmed?,referralCode?,partnerCode?,partnerNoticeVersion?}；伙伴码只在新会员创建事务绑定，已有会员登录不变更；国际 Say Ring 新会员必须product=say-ring且ageConfirmed=true，不收集出生日期 | 验证成功后返回商城raw会话；账号不存在时自动建立无密码会员；Say Ring缺少年龄确认返回400 minimum_age_confirmation_required | 验证码一次消费；停用账号拒绝；国内手机号使用sms记录，邮箱和国际手机号使用challengeId |
| `POST /api/saidian-mall/v1/auth/wechat/mini` | 商城小程序微信登录 | public | {code,consentVersion,consentAccepted:true,locale?,referralCode?} | 已验证会员返回商城兼容会话；未关联已验证会员返回requiresAccountBinding:true，不创建匿名账号；未配置暂不可用 | wechat_mini独立凭证和当前已发布协议；小程序平台返回的OpenID/UnionID，不能由客户端提供 |
| `POST /api/saidian-mall/v1/auth/wechat/mini/bind` | 当前已验证会员绑定小程序微信 | member | 鉴权；{code,consentVersion,consentAccepted:true,locale?} | {bound:true}；绑定冲突返回409，不合并账号或替换会话 | 微信小程序凭证、当前协议与已验证手机号/邮箱；锁定会员后逐项检查OpenID/UnionID归属 |
| `POST /api/saidian-mall/v1/auth/refresh` | 轮换商城刷新令牌 | public | {refreshToken} | 新商城兼容会话 | 核心服务 |
| `POST /api/saidian-mall/v1/auth/referral` | 锁定商城推荐关系 | member | {referralCode} | 推荐关系；已有关系不覆盖 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/bootstrap` | 商城首页初始化 | public | query:ref?，query:client?；ref=员工推荐号，可选；client=mini可选 | 轮播、分类、精选商品、公开客服配置与对应容器capabilities | 主库商城 |
| `GET /api/saidian-mall/v1/storefront/feedback` | 商城会员读取自己的反馈与客服回复 | member | 会员Bearer会话 | 最多100条，仅按当前登录userId返回；含问题、状态、replyContent和repliedAt，不返回后台管理员身份 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/feedback` | 商城会员提交问题反馈 | member | {category,content:5–2000字,contact?:联系方式,attachments?:本人有效文件UUID数组} | {id,status}；服务端绑定当前登录会员，不能代替他人提交 | 主库客服反馈 |
| `GET /api/saidian-mall/v1/storefront/products` | 商城商品列表 | public | query:*；page、pageSize、keyword、categoryId | 可售商品分页 | 主库商城 |
| `GET /api/saidian-mall/v1/storefront/products/:id` | 商城商品详情 | public | path:id；id=商品UUID | 商品、SKU和展示资料 | 主库商城/聚水潭库存快照 |
| `GET /api/saidian-mall/v1/storefront/cart` | 商城购物车 | member | 无请求体 | 本人购物车 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/cart/items` | 更新商城购物车 | member | {skuId,quantity,selected?,mode?:set\|increment} | 本人购物车；increment累计，默认set保留已有兼容性 | 核心服务 |
| `DELETE /api/saidian-mall/v1/storefront/cart/items/:id` | 删除购物车项 | member | path:id；id=购物车项UUID | 空响应 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/addresses` | 商城收货地址 | member | 无请求体 | 本人地址列表 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/addresses` | 新增或兼容更新地址 | member | Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | 收货地址 | 核心服务 |
| `PATCH /api/saidian-mall/v1/storefront/addresses/:id` | 更新收货地址 | member | path:id；id=地址UUID；Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | 收货地址 | 核心服务 |
| `DELETE /api/saidian-mall/v1/storefront/addresses/:id` | 删除收货地址 | member | path:id；id=地址UUID | 空响应 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders/preview` | 商城统一订单报价 | member | Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key；couponClaimId、pointCents、buyerRemark、invoice可选 | 兼容products/preview加整数分quote及fingerprint；券后分摊积分，不抵运费；现金至少1分；global仅CN收货/CNY，非CN地址400 delivery_country_unsupported，市场停用503 market_checkout_unavailable | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders` | 商城创建订单 | member | header:idempotency-key；Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key；expectedQuote可选，取preview.quote.fingerprint | 单个真实主库订单；未付款不扣库存，付款成功后扣；报价变化409 quote_changed且无资产写入，同键原参已创建优先返回原订单；global保存显式CN/CNY，市场与收货限制在积分/库存/券写入之前核验 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/orders` | 商城订单列表 | member | query:status?，query:group?，query:kind?；status可选 | 当前订单与旧订单只读投影 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/orders/:id` | 商城订单详情 | member | path:id；id=订单UUID或旧订单映射 | 订单详情；旧投影只读 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/orders/:id/processing` | 读取本会员订单ERP履约快照 | member | path:id；id为订单UUID；已验证会员会话 | {state,orderStatus,erpStatus,shipments,items,syncedAt,logisticsUnavailable}；事件仅id/name/time，无内部备注和操作人 | 仅本人订单；只读缓存和任务状态，不直接调用供应商 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/processing` | 刷新本会员订单ERP履约 | member | path:id；id为订单UUID；空对象 | 同读取快照；缓存过期时每单每分钟幂等排队，轮询GET读取结果 | 仅本人且NEW_SYSTEM且已关联ERP；不修改资金/库存/礼品核销；未配置明确返回 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/cancel` | 取消待付款订单 | member | path:id；id=订单UUID | {ok:true} | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/receipt` | 确认收货 | member | path:id；id=订单UUID | {ok:true} | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/after-sales` | 提交商城商品售后 | member | path:id；id=订单UUID；{type,reason,items:[{orderItemId,quantity}],orderVersion?,requestedCents?,description?,evidenceFileIds?:UUID[],evidenceImages?,idempotencyKey?}；新上传图片最多9个不同本人ID；global禁止非空外部evidenceImages | 售后记录占用可退数量，图片存file:UUID私有引用；同键同完整原请求优先恢复，换内容409；积分订单金额不能任意修改，现金确认后按行返积分；纯积分行审核后内部结算 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/after-sales/:saleId/return-logistics` | 登记本人售后寄回物流 | member | path:id，path:saleId；logisticsCompany、trackingNo、version；仅WAITING_RETURN退货退款或换货 | 保存单号但保持待寄回状态；归属、版本校验，相同内容可幂等重试 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/orders/:id/after-sales/preview` | 商品售后资金预览 | member | path:id；id=订单UUID；{type,items:[{orderItemId,quantity}]} | 订单版本、商品现金退款、单列运费退款、积分返还；按原分摊累计数量差额 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/points` | 本人积分抵扣余额与流水 | member | query:page?；page从1开始，每页20条 | balanceCents未知为null，verified、items、pagination；不换算旧积分单位 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/orders/:id/logistics` | 商城订单物流 | member | path:id；id=订单UUID | 物流公司、单号和轨迹 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/favorites` | 商城收藏列表 | member | 无请求体 | 本人收藏商品 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/favorites/:productId` | 收藏或取消商品 | member | path:productId；productId=商品UUID；{enabled:boolean} | 保存结果 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/coupons` | 商城优惠券 | member | 无请求体 | 本人可用及历史券 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/coupons/code/claim` | 输入优惠码领取优惠券 | member | {code:4-32位字母、数字、_或-；服务端统一转大写} | 本人领取记录；仅匹配后台启用且有效的唯一优惠码；员工可分发不影响顾客凭码领取，错误不泄露券状态 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/coupons/:id/claim` | 领取优惠券 | member | path:id；id=优惠券UUID | 领取记录；重复领取幂等 | 核心服务 |
| `GET /api/saidian-mall/v1/storefront/coupons/available` | 商城领券中心 | member | query:page?；page=页码，默认1，每页20；会员鉴权 | 公开有效券、本人是否已领、是否还有额度；不暴露员工赠券库存 | 核心服务 |
| `POST /api/saidian-mall/v1/storefront/reviews` | 商城商品评价 | member | {orderItemId,rating,content,images?} | 评价记录 | 核心服务 |
| `POST /api/saidian-mall/v1/payments/create` | 商城创建统一支付单 | member | {orderId,channel,idempotencyKey?} | 支付单及渠道调用参数；不等于支付成功；global仅CNY商城订单的wechat_jsapi/wechat_h5/wechat_native/alipay_wap/alipay_page | 未配置或出站暂停返回503；global JSAPI必须当前公众号绑定且ACTIVE、邮箱或手机号已真实验证；临时任意码账号禁止交易；商户/验签/回调完整性在资金关系创建前与出站前复验 |
| `POST /api/saidian-mall/v1/payments/wechat/notify` | 兼容微信支付回调 | public | header:*；微信支付签名头和密文通知 | 微信约定确认响应 | 微信支付 |
| `POST /api/saidian-mall/v1/payments/wechat/refund-notify` | 兼容微信退款回调 | public | header:*；微信支付签名头和密文通知 | 微信约定确认响应 | 微信支付 |
| `POST /api/saidian-mall/v1/payments/alipay/notify` | 兼容支付宝回调 | public | 支付宝表单参数 | success/failure文本 | 支付宝 |
| `GET /api/saidian-mall/v1/wecom/authorize-url` | 生成企业微信员工登录地址 | public | query:redirectUri；redirectUri必须是后台允许的HTTPS域名 | 企业微信OAuth地址；不代表已登录 | 企业微信；未配置返回503 |
| `POST /api/saidian-mall/v1/wecom/oauth` | 企业微信员工登录 | public | {code}；仅接受企业微信返回的一次性登录码 | 独立员工会话和脱敏员工摘要 | 企业微信；未配置返回503 |
| `GET /api/saidian-mall/v1/wecom/me/dashboard` | 员工推广业绩 | employee | query:*；range=today\|7d\|30d\|month\|custom；from/to为YYYY-MM-DD；page/pageSize | 服务端日期统计与订单分页，奖金冻结/可用/提现中分列，未取得钱包为null；时间口径独立标注 | 主库商城 |
| `GET /api/saidian-mall/v1/wecom/me/promotion` | 生成员工推广素材 | employee | query:productId?；productId可选商品UUID | 推荐链接、二维码和海报；链接不改变顾客或员工身份 | COMMERCE_STOREFRONT_URL商城地址配置 |
| `GET /api/saidian-mall/v1/wecom/me/coupons` | 员工可分发优惠券 | employee | 无请求体 | 可领取额度、赠券码和状态；历史链接不回显 | 主库商城 |
| `POST /api/saidian-mall/v1/wecom/me/coupons/:id/claim` | 领取员工赠券码 | employee | path:id；id=优惠券UUID；{quantity?}受批次和员工限额约束 | 一次性返回赠券链接与二维码；原始令牌不落库 | 主库商城 |
| `GET /api/saidian-mall/v1/storefront/promoter/dashboard` | 会员查看本人推广与奖金 | member | query:*；会员Bearer会话；range=today\|7d\|30d\|month\|custom；from/to为YYYY-MM-DD；page/pageSize | 只解析当前会员对应推广账户；返回本人推广订单、奖金账本摘要与提现资格 | 主库商城；首次访问按会员身份建立稳定推广账户，不依赖企业微信 |
| `GET /api/saidian-mall/v1/storefront/promoter/promotion` | 会员生成本人推广素材 | member | query:productId?；会员Bearer会话；productId可选商品UUID | 本人推广码、链接、二维码和海报 | COMMERCE_STOREFRONT_URL商城地址配置 |
| `GET /api/saidian-mall/v1/storefront/promoter/coupons` | 会员查看可分发推广优惠券 | member | 会员Bearer会话 | 可领取额度、赠券码和状态；历史原始链接不回显 | 主库商城 |
| `POST /api/saidian-mall/v1/storefront/promoter/coupons/:id/claim` | 会员领取推广赠券码 | member | path:id；会员Bearer会话；id=优惠券UUID；{quantity?}受批次和账户限额约束 | 一次性返回赠券链接与二维码；自己的推广券不会把本人绑定成自己的上级 | 主库商城 |
| `GET /api/saidian-mall/v1/storefront/promoter/withdrawals` | 会员查看本人奖金提现 | member | 会员Bearer会话 | 本人钱包、收款身份核验状态、限额和提现记录；不返回完整收款标识 | 主库商城 |
| `POST /api/saidian-mall/v1/storefront/promoter/withdrawals` | 会员申请本人奖金提现 | member | 会员Bearer会话；{amountCents,idempotencyKey} | 创建待审核提现；必须有可用奖金、已核验收款身份且后台已启用 | 仅记录申请并冻结余额，不自动发起第三方转账 |
| `GET /api/saidian-mall/v1/storefront/coupon-gifts/:token` | 查看员工赠送的优惠券 | public | path:token；token=高熵一次性赠券令牌 | 优惠券、员工摘要和领取状态；不返回会员信息 | 主库商城 |
| `POST /api/saidian-mall/v1/storefront/coupon-gifts/:token/claim` | 会员领取员工赠券 | member | path:token；token=赠券令牌；需会员登录 | 本人优惠券领取记录；并发领取只成功一次 | 主库商城 |
| `GET /api/saidian-mall/v1/storefront/after-sale-images/capabilities` | 检查售后图片上传配置 | member | 需会员Bearer会话；global须真实验证邮箱或手机号，临时手机登记会话不可用 | raw JSON {enabled,maxFiles:9,maxBytes:10485760,contentTypes,reason?}；配置缺失返回enabled=false；只检查配置，不代表真实存储回执 | 私有object_storage配置；不返回密钥、桶名或公开链接 |
| `POST /api/saidian-mall/v1/storefront/after-sale-images` | 上传本人售后图片 | member | file:file；multipart/form-data字段file；每请求1张JPEG/PNG/WebP，实际大小≤10MiB；每分钟12次；会员Bearer认证，global临时会话拒绝 | HTTP201 raw JSON {id,byteSize,contentType,sha256}；只返回FileObject UUID，不返回公开URL；无文件/类型伪装400，超限413，过频429，未配置或存储失败503 | 私有object_storage；成功上传不是售后申请，申请另传evidenceFileIds |
| `GET /api/saidian-mall/v1/storefront/after-sale-images/:id` | 读取本人私有售后图片 | member | path:id；id=本人ACTIVE、commerce_after_sale用途文件UUID；会员Bearer放请求头，不放URL | HTTP200原始二进制image/jpeg、image/png或image/webp，不含JSON包裹；private,no-store及nosniff；他人文件/不存在404，未登录或global临时会话401，存储失败503 | 私有object_storage；不能通过公开头像地址读取 |
| `GET /api/saidian-mall/v1/storefront/gift-redemptions/capabilities` | 礼品兑换是否开放 | public | 无 | {enabled}；中国站，默认关闭 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/validate` | 验证礼品卡 | public | {cardNo:8位数字且8开头,checkCode:6位数字} | 短时token、商品、可兑规格；不返回校验码或哈希 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/session` | 恢复未完成兑换 | public | {token} | 卡片与商品摘要；仅校验卡片，不授予订单或地址权限 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/sms/request` | 发送礼品兑换专用短信 | public | {token,mobile:中国大陆手机号} | 有效期300秒，重发间隔60秒；生产不回显验证码 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/sms/verify` | 验证手机号并登录或注册会员 | public | {token,mobile,code,consentAccepted:true,consentVersion:当前商城已审已发布版本} | 商城会话；证明绑定本次兑换卡、会员和会话，15分钟有效 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/preview` | 预览免费礼品兑换 | member | {token,skuId,addressId} | 商品和地址快照、fingerprint、数量1、实付和运费0；ERP与本地SKU均须启用且库存大于0；缺货409，卡片不消耗 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/submit` | 核销礼品卡并生成订单 | member | {token,skuId,addressId,fingerprint,requestKey:8至128字符} | {orderId,orderNo}；一卡一单；事务内核销、结算、扣库存及ERP排队 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/storefront/gift-redemptions/result` | 查询本人原兑换结果 | member | {token} | {completed,orderId?,orderNo?}；仅本次验证会员可查 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saidian-mall/v1/auth/health-screen/scan` | 核对扫码登录请求 | public | 扫码票据 | 四位核对码、有效期 | 不提供会员资料 |
| `POST /api/saidian-mall/v1/auth/health-screen/approve` | 手机端确认大屏登录 | member | 已登录会员、扫码票据 | approved | 限有效正式会员会话、一次确认 |
| `GET /api/saidian-mall/v1/partner/status` | 当前会员合作申请与账户状态 | member | 已验证商城会员会话 | {partner,application}；仅该会员数据 | 主库；会员绑定独立于推广归属 |
| `POST /api/saidian-mall/v1/partner/applications` | 会员提交合作申请 | member | {name,contactName,mobile,region,description,idempotencyKey} | 申请；同一会员仅一个待审核或通过申请，重试不重复 | 已验证会员；总管理员审核 |
| `POST /api/saidian-mall/v1/partner/login-ticket` | 商城会员进入合作平台 | member | {codeChallenge}；浏览器S256 PKCE摘要，已验证商城会话 | {ticket,expiresAt}；哈希存储，120秒一次性凭证 | 已审核或人工明确绑定的启用账户；不按手机号或姓名猜测身份 |

## 中国商城公开商品页面（5）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `GET /global/saidian-mall/catalog` | 中国站公开商品目录 | public | query:page?；可选正整数 page | HTML 商品列表与分页链接 | 已上架、未归档的商品 |
| `GET /global/saidian-mall/catalog/category/:id` | 中国站商品分类展示页 | public | path:id，query:page?；path:id 分类 UUID，可选 page | HTML 分类商品列表 | 公开且包含在售商品的分类 |
| `GET /global/saidian-mall/catalog/product/:id` | 中国站公开商品规格与价格 | public | path:id；path:id 商品 UUID | HTML 商品资料、启用规格及售价 | 按商城公开商品与市场配置读取 |
| `GET /global/saidian-mall/catalog/sitemap.xml` | 中国站商城网站地图 | public | query:page?；大目录按 page 分片 | XML 公开分类与商品链接 | 已上架、未归档的商品 |
| `GET /robots.txt` | 中国站商城抓取说明 | public | 无参数 | 文本，包含商品网站地图地址 | 中国站 |

## 礼品卡独立查询（4）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/saydian-app/gift-query/v1/login` | 礼品卡独立查询账号登录 | public | {username,password}；查询专用账号，不接受会员或后台登录 | {token,expiresAt,username,displayName}；8小时会话，no-store | 独立查询账号；按IP和账号数据库限流；维护停写时不可登录 |
| `GET /api/saydian-app/gift-query/v1/me` | 查询账号当前登录 | gift-query | Bearer查询会话 | {username,displayName,expiresAt}；no-store | 独立查询会话；停用或重设后失效 |
| `POST /api/saydian-app/gift-query/v1/logout` | 退出礼品卡查询 | gift-query | Bearer查询会话；空请求体 | {loggedOut:true} | 撤销本次查询会话 |
| `POST /api/saydian-app/gift-query/v1/query` | 按卡号批量查询是否兑换 | gift-query | Bearer查询会话；{cardNos}：8开头8位卡号，字符串或字符串数组；去重最多100张 | {items:[{cardNo,status:REDEEMED/NOT_REDEEMED/NOT_FOUND,orderNo:string\|null}],cardCount,redeemedCount,missingCount,queriedAt} | 事务写入结果快照日志后返回；仅查卡号与订单号，无会员/地址/校验码；限流；维护停写时不可查询 |

## V2 App 接口（248）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `GET /api/saydian-app/v2/auth/capabilities` | 国际账号可用能力 | public | query:locale?，query:product?，query:appProduct?；Say Ring明确product=say-ring，省略时为saydian-global；中文版另传appProduct=saydian-app-cn，仅选择cn_wechat_login，不改变账号/协议product；仅APP_REALM=global | {realm,product,defaultLocale,supportedLocales,registration:{email,sms,verificationRequired},login:{email,sms,wechatApp:{enabled,appId,phoneBindingAvailable}},recovery:{email,sms},smsCountries,verification,consentVersion,legal}；Say Ring只返回say_ring_*文档；微信仅返回公开AppID，中文版未配置不回退原有微信配置 | 国际独立数据库、对应产品已审协议、验证码渠道及独立微信移动应用配置 |
| `POST /api/saydian-app/v2/auth/verification-code` | 国际邮箱/手机号验证码 | public | {channel:email\|sms,identifier,purpose:register\|reset_password,locale?,product?}；Say Ring必须product=say-ring；sms必须E.164 | {challengeId,expiresIn:300,retryAfter:60,maskedIdentifier}；不返回验证码 | email_otp已验收的企业微信邮箱或webhook、sms_global渠道与对应产品已审协议 |
| `POST /api/saydian-app/v2/auth/register-with-code` | 国际已验证账号注册 | public | {challengeId,code,password,nickname?,consentVersion,locale?,product?,ageConfirmed?}；Say Ring必须product=say-ring且ageConfirmed=true，不收集出生日期；consentVersion必须来自同产品当前已审协议 | Session；国际UUID账号，与国内账号不互通；缺少年龄确认返回400 minimum_age_confirmation_required | 已送达未消费的国际验证码与对应产品已发布协议 |
| `POST /api/saydian-app/v2/auth/register` | 账号注册 | public | 国内环境仍阻止裸密码注册；国际环境仅在GLOBAL_UNVERIFIED_REGISTRATION_ENABLED=true时接受{channel,identifier,password,nickname?,consentVersion,locale?,product?,ageConfirmed?}；Say Ring必须product=say-ring且ageConfirmed=true，不收集出生日期 | 国际环境签发Session，但联系方式保持未验证；缺少年龄确认返回400 minimum_age_confirmation_required；关闭临时开关后未验证会话不可续期 | 国际独立数据库、对应产品已审协议与显式临时开关；需验证联系方式的商城能力仍阻断 |
| `POST /api/saydian-app/v2/auth/login` | 密码登录 | public | 国内{mobile/username,password}保持不变；国际主App{channel:email\|sms,identifier,password}。Say Ring必须{channel,identifier,password,product:say-ring,locale,consentVersion,consentAccepted:true}；只对已有账号认证后写入say_ring_*同意，不建号、不改验证状态、不记录年龄确认 | Session；Say Ring缺少明确同意400 consent_required、专属已审协议不可用503 legal_unavailable、版本过期409 consent_outdated；凭据/账号状态仍为不枚举401 | Say Ring两份同版本已审协议；邮箱验证码另需login.email=true |
| `POST /api/saydian-app/v2/auth/wechat-login` | 原生微信授权登录 | public | {code,state,platform:android/ios/harmony,consentAccepted:true,consentVersion,locale?,product?}；Say Ring必须product=say-ring；只提交一次性 code，密钥仅在服务端 | 已绑定且已验证手机号返回Session；首次授权返回{requiresPhoneBinding,bindTicket,expiresIn,wechatProfile,wechatProfileProof}，不创建未验证会员 | 微信开放平台移动应用与对应产品已审协议 |
| `POST /api/saydian-app/v2/auth/wechat-phone-code` | 原生微信首次登录申请手机验证码 | public | {bindTicket,identifier:E.164手机号,consentVersion,locale?,product?}；Say Ring必须product=say-ring | {challengeId,expiresIn,retryAfter,maskedIdentifier}；验证码不回显，票据和手机号共同限频 | 有效微信绑定票据、对应产品已审协议和真实短信渠道 |
| `POST /api/saydian-app/v2/auth/wechat-bind-phone` | 原生微信首次登录绑定手机号 | public | {bindTicket,challengeId,code:6位数字,consentVersion,locale?,product?,ageConfirmed?,wechatProfileProof}；Say Ring必须product=say-ring；仅会创建会员时ageConfirmed必须为true，不收集出生日期 | Session；缺少年龄确认返回400 minimum_age_confirmation_required；验证码、微信票据和配置均一次性校验；同手机号映射H5现有会员，OpenID/UnionID冲突409且不自动合并；同意记录写入对应产品文档类型 | 有效微信绑定票据和未消费短信验证码 |
| `POST /api/saydian-app/v2/auth/sms-code` | 发送验证码 | public | {mobile,usage:register/reset_password} | 发送状态；不返回验证码 | 短信供应商 |
| `POST /api/saydian-app/v2/auth/register-with-sms` | 短信注册 | public | {mobile,code,password,nickname?,consentVersion} | Session | 短信供应商 |
| `POST /api/saydian-app/v2/auth/reset-password` | 验证码重置密码 | public | 国内{mobile,code,password/newPassword}；国际{challengeId,code,password,product?} | Session；旧会话失效 | 对应部署的验证码供应商 |
| `POST /api/saydian-app/v2/auth/refresh` | 轮换刷新令牌 | public | {refreshToken}。客户端串行刷新并替换令牌。中国站赛电国内版和 Say Ring 普通会员新登录的固定期限为 365 天，从原登录时刻起算。存量会话沿用原到期时间。 | Session，访问令牌有效期 15 分钟 | 核心服务 |
| `POST /api/saydian-app/v2/auth/logout` | 退出当前会话 | member | 无请求体 | {loggedOut:true} | 核心服务 |
| `GET /api/saydian-app/v2/auth/migration-status` | 查询本人美国迁移核验状态 | member | 仅美国部署、当前会员会话；不接受账号参数 | {completed:false} 或已核验批次、来源/目标账号和域名、verifiedAt | 私有迁移凭证；未完成迁移不得复制手机缓存 |
| `POST /api/saydian-app/v2/auth/delete-account` | 提交账号注销申请 | member | 无请求体 | 注销任务；并非立即删除全部数据 | 核心服务 |
| `GET /api/saydian-app/v2/billing/offers` | 健康报告购买方案 | public | query:platform?；platform=android/ios/h5/mini_program/web，可选 | 后台启用且当前有效的版本化价格方案 | 核心服务 |
| `POST /api/saydian-app/v2/billing/payments/wechat/refund-notify` | 微信退款结果回调 | public | header:*；微信支付API v3加密通知；必须校验平台签名并解密 | SUCCESS确认；处理中、关闭或异常不伪报退款成功 | 微信支付 |
| `POST /api/saydian-app/v2/billing/payments/wechat/app/refund-notify` | App 微信退款结果回调 | public | header:*；微信支付API v3加密通知；仅接受绑定 wechat_pay_app 的支付单 | SUCCESS确认；处理中、关闭或异常不伪报退款成功 | App 微信支付 |
| `GET /api/saydian-app/v2/billing/entitlements` | 健康报告权益 | member | 无请求体 | 可用次数及30天会员到期时间 | 核心服务 |
| `POST /api/saydian-app/v2/billing/payments` | 创建统一支付单 | member | {businessType,businessId,offerId?,channel,platform,idempotencyKey}；金额和权益由服务端确定 | PaymentIntent及渠道调用参数；不等于付款成功；global仅CNY商城订单的wechat_jsapi/wechat_h5/wechat_native/alipay_wap/alipay_page；StoreKit沿用原规则 | 未配置或出站暂停返回503；global其他业务/币种/原生App或小程序支付503 payment_unavailable，创建资金关系前拒绝；同键同单已有支付优先返回 |
| `GET /api/saydian-app/v2/billing/payments/alipay/return/:orderId` | 支付宝网页支付返回商城 | public | path:orderId；orderId=商城订单UUID；第三方追加的查询参数不进入前端片段路由 | 303跳转到固定商城订单详情页 | 不据回跳本身确认付款；订单页只接受服务端验签通知或签名查单结果 |
| `GET /api/saydian-app/v2/billing/payments/:id` | 查询支付结果 | member | path:id；id=PaymentIntent UUID | 本人支付状态；客户端应以服务端状态为准 | 核心服务 |
| `POST /api/saydian-app/v2/billing/apple/transactions/verify` | 验证StoreKit交易 | member | {paymentIntentId,signedTransactionInfo} | 验证成功后的支付与权益 | Apple App Store Server；未配置返回503 |
| `POST /api/saydian-app/v2/billing/apple/notifications` | 接收App Store Server Notifications V2 | public | {signedPayload}；外层和内层JWS均须通过Apple证书链验证 | {received:true}；退款或撤销会收回对应报告权益 | Apple App Store Server |
| `POST /api/saydian-app/v2/billing/payments/wechat/notify` | 微信支付验签通知 | public | header:*；微信支付V3原始JSON及Wechatpay签名头 | 微信要求的SUCCESS响应；事件幂等 | 微信支付V3 |
| `POST /api/saydian-app/v2/billing/payments/wechat/app/notify` | App 微信支付验签通知 | public | header:*；微信支付V3原始JSON及Wechatpay签名头；仅接受绑定 wechat_pay_app 的支付单 | 微信要求的SUCCESS响应；事件幂等 | App 微信支付V3 |
| `POST /api/saydian-app/v2/billing/payments/alipay/notify` | 支付宝验签通知 | public | 支付宝form通知字段 | 支付宝要求的success文本；事件幂等 | 支付宝开放平台 |
| `POST /api/saydian-app/v2/billing/payments/alipay/app/notify` | App 支付宝验签通知 | public | 支付宝form通知字段；仅接受绑定 alipay_app 的支付单 | 支付宝要求的success文本；事件幂等 | App 支付宝 |
| `GET /api/saydian-app/v2/care/relationships/:id/summary` | 成员健康概览 | member | path:id；id=生效关爱关系UUID | {metrics,records}；仅有效授权指标的最新记录；关系或权限失效403；读取审计 | 核心服务 |
| `GET /api/saydian-app/v2/care/relationships/:id/health/:recordId/ecg` | 读取授权成员私有心电波形 | member | path:id，path:recordId；id=生效关爱关系UUID；recordId=数据所属成员clientRecordId | gzip JSON数值数组；每次复核关系、ECG权限和记录归属；响应头x-content-sha256、x-ecg-sample-rate、x-ecg-sample-count；失权403 | 私有文件存储 |
| `GET /api/saydian-app/v2/care/relationships` | 关爱关系列表 | member | 无请求体 | CareRelationship[]，含 direction、双方昵称、授权指标 | 核心服务 |
| `POST /api/saydian-app/v2/care/invitations` | 邀请查看对方健康数据 | member | 国内{mobile}；国际{identifier:email/E.164}；仅同部署账号域；不能自邀；已生效返回 409 | CareRelationship；UUID；逐指标授权不变 | 核心服务 |
| `POST /api/saydian-app/v2/care/relationships/:id/respond` | 接受或拒绝邀请 | member | path:id；id=关系 UUID；{accepted:boolean}；仅收件人可操作 | CareRelationship；接受后仍需逐指标授权 | 核心服务 |
| `POST /api/saydian-app/v2/care/relationships/:id/permissions` | 共享本人指标 | member | path:id；id=关系 UUID；{metrics:规范指标数组,expiresAt?:ISO8601}；仅数据所属人；[] 撤销全部指标 | CareRelationship | 核心服务 |
| `DELETE /api/saydian-app/v2/care/relationships/:id` | 撤销关爱关系 | member | path:id；id=关系 UUID；任一参与方可撤销 | CareRelationship；撤销后不能查询 | 核心服务 |
| `GET /api/saydian-app/v2/care/relationships/:id/health` | 按授权查看健康数据 | member | path:id，query:metric，query:from，query:to；id=关系 UUID；metric 必填；from/to=ISO8601；缺省近 7 天；左闭右开 | HealthRecord[]；逐指标授权并记录审计，拒绝 403 | 核心服务 |
| `GET /api/saydian-app/v2/commerce/after-sale-images/capabilities` | App检查售后图片上传配置 | member | 国际App V2会员Bearer会话；须真实验证邮箱或手机号 | v2 data包裹{enabled,maxFiles:9,maxBytes:10485760,contentTypes,reason?}；配置缺失返回enabled=false；不代表真实存储回执 | 私有object_storage；仅App V2路由，不回退商城兼容接口 |
| `POST /api/saydian-app/v2/commerce/after-sale-images` | App上传本人售后图片 | member | file:file；multipart/form-data字段file；每请求1张JPEG/PNG/WebP，实际大小≤10MiB；每分钟12次；国际App V2会员Bearer认证 | HTTP201 v2 data包裹{id,byteSize,contentType,sha256}；只返回本人FileObject UUID；无文件/类型伪装400，超限413，过频429，未配置或存储失败503 | 私有object_storage；上传成功不代表售后申请成功，申请另传evidenceFileIds |
| `GET /api/saydian-app/v2/commerce/after-sale-images/:id` | App读取本人私有售后图片 | member | path:id；id=本人ACTIVE、commerce_after_sale用途文件UUID；国际App V2会员Bearer放请求头，不放URL | HTTP200原始二进制image/jpeg、image/png或image/webp；private,no-store及nosniff；他人文件/不存在404，未登录401，存储失败503 | 私有object_storage；不能通过公开地址或兼容头像接口读取 |
| `GET /api/saydian-app/v2/commerce/capabilities` | App商城可用能力 | public | query:locale?；locale可选；国际App V2公开读取 | 当前真实开放市场、币种小数位、维护状态及可用于android/ios的支付方式；能力缺失不推测可下单 | global.markets与已核验支付配置；不返回密钥 |
| `GET /api/saydian-app/v2/commerce/markets` | 国际市场可用状态 | public | query:product?，query:platform?；product/platform可选 | {markets:[{countryCode,currency,currencyExponent,commerceEnabled,paymentChannels:[]}]}；未配置默认为CN/CNY且commerceEnabled=true；显式停用保留 | global.markets；支付可用性另查capabilities；仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/commerce/home` | 商城首页 | public | query:product?，query:platform?；product/platform可选 | 主库商城首页数据 | 主库商城；支付操作还依赖已验收的支付渠道配置；仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/commerce/products` | 商城商品列表 | public | query:*；page、pageSize、keyword、categoryId、sort；product/platform可选 | 主库商品分页 | 主库商城；支付操作还依赖已验收的支付渠道配置；仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/commerce/products/:id` | 商城商品详情 | public | path:id，query:product?，query:platform?；id=商品UUID；product/platform可选 | 主库商品及SKU | 主库商城；支付操作还依赖已验收的支付渠道配置；仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/commerce/cart` | 购物车 | member | 无请求体 | 本人主库购物车 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/cart/items` | 更新购物车项 | member | {skuId,quantity,selected?} | 本人主库购物车 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `DELETE /api/saydian-app/v2/commerce/cart/items/:id` | 删除购物车项 | member | path:id；id=购物车项UUID | 删除结果 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/addresses` | 地址列表 | member | 无请求体 | Address[] | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/addresses/:id` | 地址详情 | member | path:id；id=商城地址 ID | Address | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/addresses` | 新增地址 | member | Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | Address | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `PATCH /api/saydian-app/v2/commerce/addresses/:id` | 更新地址 | member | path:id；Address：name/realname、mobile、province/city/district、detail/address_details、isDefault/is_default；旧地区码字段见调用手册 | Address | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `DELETE /api/saydian-app/v2/commerce/addresses/:id` | 删除地址 | member | path:id；id=商城地址 ID | {deleted:true} | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/orders` | 当前订单与历史投影 | member | query:status?，query:group?，query:kind?；status=商城订单枚举；或group=pending_shipment\|after_sales，互斥可选 | Order[]；按服务端完整数据筛选，待发货含已付款，售后包含已处理记录；历史投影只读 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/preview` | 预览商城订单 | member | Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key | 收货地址、商品和服务端金额及quote.fingerprint；不创建订单；global非CN地址400 delivery_country_unsupported，已停用市场503 market_checkout_unavailable | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/orders/:id` | 订单详情 | member | path:id；id=主库订单UUID或旧投影ID | Order | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders` | 多商品创建单个商城订单 | member | header:idempotency-key；Order：addressId/address_id、items:[{skuId/sku_id,quantity/num}]；旧单品可用 data=JSON 字符串；每次新购买使用新的 Idempotency-Key；expectedQuote可选，取preview.quote.fingerprint | Order；下单不扣库存，验证付款成功后扣一次，允许已付款超卖；报价变化409 quote_changed且无资产写入，同键原参已创建优先返回原订单；global仅CN收货且currency=CNY | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/:id/receipt` | 确认收货 | member | path:id；id=主库订单UUID | {received:true}；旧订单拒绝409 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/:id/cancel` | 取消待付款订单 | member | path:id；id=商城订单UUID | 取消结果并恢复本地库存占用；旧订单拒绝409 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/:id/after-sales` | 申请售后 | member | path:id；id=主库订单UUID；{type,reason,requestedCents?,description?,evidenceFileIds?:UUID[],evidenceImages?,idempotencyKey?}；新图片先上传，最多9个不同本人文件ID；global禁非空外部evidenceImages | 主库售后记录，图片引用为file:UUID；旧订单拒绝409；同键原完整请求恢复，不重传或更换图片ID | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/:id/after-sales/preview` | App预览售后金额 | member | path:id；id=主库订单UUID；{type,items:[{orderItemId,quantity}]}；只报价不退款 | 订单版本、商品现金退款、运费、积分返还与现金退款合计；客户端提交时须保留本次报价 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/orders/:id/after-sales/:saleId/return-logistics` | App登记寄回物流 | member | path:id，path:saleId；id=订单UUID，saleId=售后UUID；{logisticsCompany,trackingNo,version} | 更新后的售后记录；只登记本人等待退货的申请，不自动确认商家收货或退款 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/orders/:id/logistics` | 订单物流 | member | path:id；id=主库订单UUID | 物流轨迹数组 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/v2/commerce/payments` | 生成 App 支付参数 | member | header:idempotency-key；{orderId,channel:wechat_app/alipay_app}；金额以商城订单为准；幂等头透传 | {paymentNo,channel,invoke}；不等于付款成功 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/v2/commerce/favorites` | 收藏商品列表 | member | 无请求体 | 当前可售商品卡片数组 | 主库商城 |
| `PUT /api/saydian-app/v2/commerce/products/:id/favorite` | 收藏或取消收藏 | member | path:id；id=商品UUID；{enabled:boolean} | 保存结果 | 主库商城 |
| `GET /api/saydian-app/v2/commerce/coupons` | 本人优惠券 | member | 无请求体 | 优惠券领取与使用状态 | 主库商城 |
| `GET /api/saydian-app/v2/commerce/coupons/available` | App领券中心 | member | query:page?；page=页码，默认1，每页20；会员鉴权 | 公开有效券、本人是否已领、可领取状态及分页；不暴露员工赠券库存 | 主库商城 |
| `POST /api/saydian-app/v2/commerce/coupons/code/claim` | App输入优惠码领券 | member | {code:4-32位字母、数字、_或-} | 本人领取记录；错误不泄露优惠券内部状态 | 主库商城 |
| `POST /api/saydian-app/v2/commerce/coupons/:id/claim` | 领取优惠券 | member | path:id；id=优惠券UUID | 领取记录；重复领取幂等 | 主库商城 |
| `POST /api/saydian-app/v2/commerce/reviews` | 评价已收货商品 | member | {orderItemId,rating,content,images?} | 评价记录 | 主库商城 |
| `GET /api/saydian-app/v2/commerce/points` | App积分余额与流水 | member | query:page?；page=页码，默认1，每页20；会员鉴权 | 本人已核验余额或不可用状态、真实流水与分页；null不转为0 | 主库商城 |
| `GET /api/saydian-app/v2/content/categories` | 文章分类 | public | query:parentId?，query:locale?，header:accept-language?，query:product?，query:platform?；parentId 可选 UUID；缺省顶级；国际按locale/Accept-Language精确匹配，默认en；product可选shared\|saidian\|saydian-global\|say-ring；platform可选ios | ArticleCategory[]；分类跨App共用，未翻译不回退其他语言 | 仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/content/articles` | 已发布文章 | public | query:categoryId?，query:page?，query:pageSize?，query:locale?，header:accept-language?，query:product?，query:platform?，query:q?；categoryId、q（标题或摘要）可选；page默认1/pageSize默认20最大50；locale/Accept-Language；product可选，默认saydian-global；platform可选ios | {items,total,page,pageSize}；只返回指定App及通用已发布对应语言文章 | 仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/content/articles/:id` | 文章详情 | public | path:id，query:locale?，header:accept-language?，query:product?，query:platform?；id=UUID或迁移旧ID；locale/Accept-Language；product可选，默认saydian-global；platform可选ios | Article；不属于指定App、未发布、未来发布或语言不匹配均404 | 仅显式product=say-ring&platform=ios受moduleVisibility控制，关闭/缺失/无效时404；调用方声明不代替账号权限；旧请求及其他App不变 |
| `GET /api/saydian-app/v2/content/legal/:type` | 协议文档 | public | path:type，query:version?，query:locale?；type=文档类型；version可选；国际locale必选当前capabilities法律文档locale | 国内LegalDocument；国际GlobalLegalDocument（reviewed+active+published）；未发布404 | 核心服务 |
| `GET /api/saydian-app/v2/content/legal-page/say-ring/:type` | Say Ring 当前已发布法律 HTML 页面 | public | path:type；type=privacy\|terms；固定产品say-ring，首选zh-Hans，按法律同意契约回退已审英文；不接受版本或产品覆盖 | text/html，无JSON包裹；同版本已审激活协议对；隐私页另展示当前专属睡眠AI说明；无可用协议503、未知类型404；只读、不记录同意 | GlobalLegalDocument；公开/say-ring/privacy与/say-ring/terms代理到此，不改变App JSON接口 |
| `GET /api/saydian-app/v2/ai/messages` | 本人 AI 历史 | member | query:sessionId?；sessionId 可选客户端会话标识 | 最近 20 个会话及消息 | 核心服务 |
| `POST /api/saydian-app/v2/ai/messages` | AI 提问 | member | {content/message,sessionId?,locale?}；正文 1–4000 字符；国际8语默认使用会话/账号语言或en | {id,conversationId,role,content,createdAt} | AI 供应商；未配置返回 503；语言指令不改变健康安全边界 |
| `GET /api/saydian-app/v2/health/cycle-cn/changes` | 读取本APP周期增量 | member | query:owner，query:cursor?，query:schemaVersion?；owner哈希、cursor非负整数、schemaVersion=2；Bearer会员 | {rows,cursor,epoch,schemaVersion}；无缓存 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `POST /api/saydian-app/v2/health/cycle-cn/sync` | 同步本APP周期记录 | member | ownerHash、epoch、offsetMinutes、schemaVersion=2、rows每批至多40项；逐条mutationId和baseRevision | {results,sequence}；重复请求回执、冲突及删除代次检查 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `GET /api/saydian-app/v2/health/cycle-cn/prediction` | 计算本APP周期参考 | member | query:owner，query:offsetMinutes?；owner、offsetMinutes；仅参考，不确认排卵或用于避孕 | 基于本APP周期记录的预测快照 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `GET /api/saydian-app/v2/health/cycle-cn/ai-availability` | 本APP周期AI可用性 | member | query:owner；owner；只读取配置和说明，不调用模型 | {available,granted,version,document}；独立说明、配置、同意及CN隐藏AI门禁 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `POST /api/saydian-app/v2/health/cycle-cn/analysis-consent` | 单独选择本APP周期AI授权 | member | ownerHash、granted布尔、version；撤回不受隐藏AI阻碍 | 当前本APP周期AI可用性 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `POST /api/saydian-app/v2/health/cycle-cn/explanation` | 生成本APP周期参考解读 | member | ownerHash、offsetMinutes；仅配置就绪且单独授权才调用模型 | 安全模板或经约束的建议动作；不传身份、日期或原始读数 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `GET /api/saydian-app/v2/health/cycle-cn/night-features` | 读取本APP允许的真实夜间特征 | member | query:owner；owner；遵守CN指标公开显示设置 | {value,inputHash,asOf}；采样来源和时间窗不足不补值 | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `POST /api/saydian-app/v2/health/cycle-cn/erase` | 删除本APP全部周期资料 | member | ownerHash、confirmed=true；需会员本人确认 | {deleted,sequence}；清空本APP周期资料、撤回本APP周期AI同意、增加删除代次，不影响Say Ring | 仅CN独立CnCycle表；同账号其他APP周期记录、设置与授权不变；用户鉴权和owner双校验 |
| `GET /api/saydian-app/v2/health/cycle/changes` | 本人周期增量记录 | member | query:owner，query:cursor?，query:schemaVersion?；owner=当前账号SHA256保护；cursor非负整数 | rows,cursor,hasMore,epoch；每页200；删除标记；no-store | 本人鉴权、独立周期表；不含关爱授权 |
| `POST /api/saydian-app/v2/health/cycle/sync` | 周期离线队列同步 | member | ownerHash、offsetMinutes、epoch、rows最多40项；id/kind/data/deleted/baseRevision/mutationId | 逐条ACK或冲突原行、sequence；幂等重放 | 本人锁、乐观版本、用途确认、重叠校验；无戒指写入 |
| `GET /api/saydian-app/v2/health/cycle/prediction` | 不可改写的周期参考快照 | member | query:owner，query:offsetMinutes?；owner、offsetMinutes | id,prediction,sourceSequence,createdAt；calendar-v1 | 至少3完整周期且无漏记；增强清单为空 |
| `GET /api/saydian-app/v2/health/cycle/ai-availability` | 独立周期AI说明及可用性 | member | query:owner；owner | available,granted,version,document；无凭据 | 已审发布专属说明和匹配配置；不复用睡眠同意 |
| `POST /api/saydian-app/v2/health/cycle/analysis-consent` | 周期AI单独授权或撤回 | member | ownerHash,granted:boolean,version；撤回无需版本 | 当前可用性与授权状态 | 最新已审说明；不自动接受其他协议 |
| `POST /api/saydian-app/v2/health/cycle/explanation` | 基于结构化事实的周期解读 | member | ownerHash,offsetMinutes | prediction,action,aiGenerated,sourceSequence,nightly,featureHash；仅审核建议枚举 | 第三方仅摘要；前后检查记录版本/授权；失败固定模板 |
| `GET /api/saydian-app/v2/health/cycle/night-features` | 本人合格夜间描述特征 | member | query:owner；owner | value={features,summary},inputHash,asOf；增强恒false | 真实睡眠窗、同来源固件算法、覆盖/缺口过滤；不回写原值 |
| `POST /api/saydian-app/v2/health/cycle/erase` | 删除本人全部周期数据 | member | ownerHash,confirmed:true | deleted,sequence；epoch增加，旧队列不能复活 | 清除周期载荷/报告/幂等副本，撤回周期AI；保留其他健康数据 |
| `GET /api/saydian-app/v2/devices/binding-history-status` | 只读确认旧会员绑定历史 | member | query:product，query:deviceId；product=say-ring；deviceId=当前精确 SDK 标识 | {product:say-ring,deviceId,priorBindingConfirmed:boolean}；会员行锁内确认，目标存在时要求同会员其他设备首次入库早于目标30秒以上，目标不存在时要求已有任一终生绑定；包含已解绑记录，无历史或不可证明时false，不写绑定、不重新授权清空 | 核心服务 |
| `GET /api/saydian-app/v2/devices` | 已绑定设备 | member | 无请求体 | Device[]；只含未解绑设备 | 核心服务 |
| `GET /api/saydian-app/v2/devices/binding-initialization-status` | 只读查询精确首次绑定决定 | member | query:product，query:deviceId，query:operationId；product=say-ring；deviceId=当前精确SDK标识；operationId=已持久化的小写UUIDv4 | {product:say-ring,deviceId,operationId,decision:preserve\|clear-issued\|not-found}；按同会员、目标、操作号读原业务回执，不返回清空授权；preserve可恢复同步，clear-issued不可重放，not-found可用同操作号请求首次决定；操作冲突或损坏409 | 核心服务 |
| `POST /api/saydian-app/v2/devices/first-binding-decision` | 可追溯的首次绑定决定 | member | 原设备绑定参数加product:say-ring,initializeFirstBinding:true,initializationOperationId:小写UUIDv4；操作号须在网络请求前按owner/target持久化 | Device附firstBindingInitialization:{product,deviceId,operationId,shouldClear}；账号锁下绑定与IdempotencyRecord同事务提交；已有preserve只读重返false，已有clear-issued报409且不重发true，跨目标复用409；业务回执不因expiresAt到期重算，账号注销时删除；不兼容旧服务端时拒绝而非降级普通POST | 核心服务 |
| `POST /api/saydian-app/v2/devices` | 上报设备连接 | member | {deviceId/hardwareId,vendor,model,displayName/name,macAddress?,firmware?,capabilities?:string[],syncCursor?,product?:say-ring,initializeFirstBinding?:boolean}；macAddress仅接受标准 MAC，iOS UUID 不可冒充 | Device；仅say-ring且显式initializeFirstBinding=true时附firstBindingInitialization:{product,deviceId,shouldClear}，账号行锁后检查含已解绑的全部绑定历史，仅首次事务返回true，丢失响应/重复上报不重新授权；更新最近连接并记录一条连接历史；完整 JSON 请求体同时保存为 `字段=值 \| 字段=值` 字符串；不是服务端蓝牙连接 | 核心服务 |
| `PATCH /api/saydian-app/v2/devices/:id/capabilities` | 更新设备能力及游标 | member | path:id；{capabilities:string[],firmware?,syncCursor?}；id=绑定记录 UUID | Device | 核心服务 |
| `DELETE /api/saydian-app/v2/devices/:id` | 解绑设备 | member | path:id；id=绑定记录 UUID | {unbound:true}；保留历史健康数据 | 核心服务 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/ecg-interpretation` | 读取版本化心电AI说明 | member | 正常会员Bearer，无目标会员参数 | noticeVersion、provider、model、disclosure、limitation、rememberConsentSupported=true；no-store | CN独立心血管总开关与AI开关；受支持的千问配置；不继承通用AI隐藏规则；v2明确当前账号本设备可记住选择并随时撤回，旧v1仅本次授权不升级 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/ecg-interpretation` | 已明确开启的心电波形摘要解读 | member | consent必须true且noticeVersion匹配，可来自本次明确开启或已记住的同版本选择；sampleFrequency为50至1000整数，sampleCount为五至一百八十秒；points为16至256个严格递增的[index,mV]原始点，mV绝对值不超过5；metrics仅heartRate/hrv/sdnn/rmssd/qt/respiratoryRate数字；拒绝身份字段 | summary、signalNotes、measurementNotes、suggestions、provider、model、generatedAt、noticeVersion、limitation；不生成疾病风险数值；校验失败503并有ECG_AI_INVALID_REPLY；版本变化409；no-store | 会员鉴权、每次确认使用审计、CN专属AI开关前后复核、停写限制、每分钟三次与单会员并发限制；仅向支持的千问发送数字摘要，无身份信息，服务端不存波形或模型回复，无迁移、不扣报告次数 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/status` | 读取赛电APP独立心血管开关 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/profile` | 读取本人基础资料及并发版本 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/profile` | 修改本人基础资料 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/risk-profile` | 读取本人四项风险问卷 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `PATCH /api/saydian-app/v2/health/cardiovascular-cn/risk-profile` | 保存四项风险问卷与并发版本 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/references` | 读取本人血压计参考记录 | member | query:cursor；正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/references` | 本人主动提交静息血压参考 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/references/:id/void` | 本人撤销血压参考 | member | path:id；正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/consent` | 读取赛电心血管独立AI说明和授权 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过；查询说明及撤回不受功能/AI关闭阻断，新增授权仍受开关和停写限制 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/consent` | 明确授权或撤回赛电心血管AI | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过；查询说明及撤回不受功能/AI关闭阻断，新增授权仍受开关和停写限制 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/risk-age` | 查询确定性风险及当前专项报告 | member | query:*；正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/shares` | 分享中文版本人心血管报告 | member | 会员提交当前周期、已选静息血压标识、inputDigest、reportId、token和可选note | 按CN独立开关、本人报告和输入摘要复核，写入saydian-app-cn七天结果快照；不接受前端结果值。报告变化409，关闭404。 | 复用RingShare/回应/通知，产品分区不混用，无迁移 |
| `POST /api/saydian-app/v2/health/cardiovascular-cn/reports` | 幂等生成赛电心血管报告并事务扣次 | member | 正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/reports` | 分页查询本人专项报告状态 | member | query:cursor；正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/health/cardiovascular-cn/reports/:id` | 复核当前授权后读取本人报告 | member | path:id；正常会员Bearer；结构见CardiovascularTransport及健康大屏资料/参考契约；不接受目标会员编号 | no-store；独立CN设置，默认关闭；sourceProduct=saydian-app-cn | 当前会员；后台总开关及CN子开关；AI另验专属cardiovascularAiEnabled严格true、CN授权及指标策略，不继承hideAi；Worker再次复核；不赋予管理员绕过 |
| `GET /api/saydian-app/v2/member-health-screen/login/options` | 查询大屏开放状态 | public | 见字段契约 | no-store | 中国站，浏览器票据与扫码票据独立 |
| `POST /api/saydian-app/v2/member-health-screen/login/session` | 交换仅本人大屏的限时会话 | member | 见字段契约 | no-store | 中国站，浏览器票据与扫码票据独立 |
| `POST /api/saydian-app/v2/member-health-screen/login/qr` | 创建三分钟微信扫码请求 | public | 见字段契约 | no-store | 中国站，浏览器票据与扫码票据独立 |
| `POST /api/saydian-app/v2/member-health-screen/login/qr/result` | 凭浏览器私密票据查询并一次领取会话 | public | 见字段契约 | no-store | 中国站，浏览器票据与扫码票据独立 |
| `POST /api/saydian-app/v2/member-health-screen/login/qr/cancel` | 取消未消费的扫码请求 | public | 见字段契约 | no-store | 中国站，浏览器票据与扫码票据独立 |
| `GET /api/saydian-app/v2/member-health-screen/me/profile` | 读取本人资料完整度 | member | 大屏会话 | 四项必填资料和缺项 | 仅本人 |
| `POST /api/saydian-app/v2/member-health-screen/me/profile` | 保存本人资料 | member | 补全缺项或凭 expectedRevision 更新姓名、性别、生日、体重及可选身高 | 保存后重新检查必填项 | 仅本人 |
| `GET /api/saydian-app/v2/member-health-screen/me` | 会员健康大屏聚合 | member | query:days；memberId=会员UUID；days=7/30/90 | HealthScreenResponse：资料、完整序列、覆盖、评分依据及版本、AI任务；no-store | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `GET /api/saydian-app/v2/member-health-screen/me/updates` | 检查会员指标更新 | member | query:days；memberId；days=7/30/90 | 分组计数、更新时间；不返回测量值；可见页面每10秒检查 | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `GET /api/saydian-app/v2/member-health-screen/me/records` | 大屏测量记录分页 | member | query:*；memberId；days、metric、cursor；审核员必填reason至少5字 | {items,nextCursor}；每页50；测量时间倒序；安全来源和质量字段；no-store | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `GET /api/saydian-app/v2/member-health-screen/me/references` | 手动参考测量历史 | member | query:cursor；memberId；cursor可选 | 每页50条，包含撤销历史；来源由录入者声明；no-store | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `POST /api/saydian-app/v2/member-health-screen/me/references` | 追加手动参考测量 | member | metric、measuredAt含时区、unit、values、method、context、requestKey | 幂等追加参考值；不修改原始HealthRecord或设备；不自动调用AI | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `POST /api/saydian-app/v2/member-health-screen/me/references/:id/void` | 撤销参考测量 | member | path:id；memberId、referenceId；reason需5至200字 | 保留历史和首次撤销理由；后续聚合排除；不覆盖历史分析快照 | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `POST /api/saydian-app/v2/member-health-screen/me/analyses` | 创建或复用独立大屏分析 | member | {days,inputDigest:SHA256,requestKey:UUID} | MemberAnalysisResult；会员级锁；相同输入复用；扣次和Outbox同事务；no-store | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `GET /api/saydian-app/v2/member-health-screen/me/analyses/:id` | 大屏分析状态与结果 | member | path:id；memberId、id均UUID | MemberAnalysisResult；READY才含正文；no-store | 大屏专用会话，只限本人；资料、开关、授权和次数按操作核验 |
| `GET /api/saydian-app/v2/member-health-screen/me/cardiovascular/profile` | 读取心血管风险资料 | member | 无请求体 | CardiovascularProfile；四项资料、版本及编辑权限；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计 |
| `PATCH /api/saydian-app/v2/member-health-screen/me/cardiovascular/profile` | 保存心血管风险资料 | member | {answers:{smoking,diabetes,treated,priorCvd},expectedRevision}；答案为布尔值或 null | CardiovascularProfile；并发修改返回409 | 中国站心血管报告开关、当前大屏访问及归属权限、审计；仅会员本人和超级管理员可修改 |
| `GET /api/saydian-app/v2/member-health-screen/me/cardiovascular/risk-age` | 获取 Framingham 心血管风险评估 | member | query:*；days=7/30/90；pressureKey 可选；选用气泵手表时可传 restingConfirmed=true；20～29岁须明确cancerHistory=false后计算30年风险，未知不估算 | CardiovascularView；风险、年龄区间、血压依据、缺项、报告状态、摘要与生成资格；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；确定性计算，不调用模型 |
| `POST /api/saydian-app/v2/member-health-screen/me/cardiovascular/reports` | 生成或复用 AI 心血管报告 | member | {days,inputDigest,requestKey,pressureKey?,restingConfirmed?,cancerHistory?}；年轻模型需与当前评估回答一致 | CardiovascularReport；同摘要复用，失败返还；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；当前健康 AI 授权和报告次数 |
| `GET /api/saydian-app/v2/member-health-screen/me/cardiovascular/reports/:reportId` | 查询 AI 心血管报告 | member | path:reportId；reportId=报告UUID | CardiovascularReport；READY 才包含正文和证据；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；读取前复核当前授权 |
| `POST /api/saydian-app/v2/member-health-screen/me/logout` | 退出大屏 | member | 大屏专用会话 | loggedOut | 撤销本浏览器大屏凭证 |
| `POST /api/saydian-app/v2/ring/cardiovascular/shares` | 分享本人心血管报告 | member | 中国站会员使用当前报告的 days、pressureKey、restingConfirmed、cancerHistory、inputDigest、reportId，以及 token 和可选 note | 重新核对会员本人报告后创建七天快照，30～74岁含已有风险年龄与十年风险；20～29岁为明确标记的三十年风险，不含风险年龄。可含公开双语观察，不含血压或癌症回答。重复请求复用同一份快照，报告变化返回409。 | 复用 RingShare、好友回应和会员通知；无需迁移 |
| `GET /api/saydian-app/v2/health/records/:recordId/ecg` | 读取本人私有心电波形 | member | path:recordId；recordId=本人clientRecordId | gzip JSON数值数组；响应头x-content-sha256、x-ecg-sample-rate、x-ecg-sample-count；无公开存储地址；不存在404 | 私有文件存储 |
| `GET /api/saydian-app/v2/health/capabilities` | 健康同步能力 | member | 无请求体 | {dailySummaryVersions:true,dailySummaryVersion:1}；只表示服务端支持日汇总版本折叠，与普通设备能力无关 | 核心服务 |
| `POST /api/saydian-app/v2/health/records/batch` | 健康批量同步 | member | header:idempotency-key；HealthBatch：JSON {records:[...]}，1–200 条；Idempotency-Key 8–160 字符必填；source可选origin/measurementSource/rawVersion原样独立存储；版本化日汇总另带aggregation:{kind:daily_summary,localDate:YYYY-MM-DD}和source.deviceId；详细记录结构见调用手册 | {acceptedIds,rejected:[{id,code,message}],nextCursor}；HTTP 成功不代表全部记录接收 | 核心服务 |
| `GET /api/saydian-app/v2/health/records` | 本人健康历史 | member | query:metric?，query:limit?，query:before?，query:product?，query:platform?，query:u19HealthVersion?；metric=规范指标；limit 正整数默认50最大200；before=上页nextCursor（不透明复合游标）；继续接受旧ISO时间；可选product=say-ring&platform=ios或product=saydian-app-cn（三平台） | {items,nextCursor}；逐条记录保持原样；日汇总只返回最新版本并回显aggregation；saydian-app-cn按独立CN公开开关、say-ring+ios按Ring公开开关在SQL分页前限制为活动/睡眠及启用的heart_rate/hrv/blood_oxygen/temperature，body_temperature对应现有temperature；stress无云指标；其他请求不变 | 仍按登录会员归属鉴权；product/platform是调用方声明，非可信App身份；不改变上传/预警/关爱接口 |
| `GET /api/saydian-app/v2/health/warning-rules` | 读取阈值提醒 | member | 无请求体 | 规则数组；未获取阈值为 null | 核心服务 |
| `GET /api/saydian-app/v2/health/warnings` | 读取提醒事件 | member | query:limit?；limit 默认 50 | 提醒数组；仅阈值提醒，不是诊断 | 核心服务 |
| `POST /api/saydian-app/v2/health/warning-rules` | 保存阈值提醒 | member | {rules:[{metric,enabled,lowThreshold?,highThreshold?,secondaryHighThreshold?,shareWithCare?}]}；目前仅本人的提醒闭环 | 保存后的规则数组 | 核心服务 |
| `GET /api/saydian-app/v2/members/me` | 本人资料 | member | 无请求体 | Profile；id仍为UUID；国际版memberNo为稳定数字展示编号，promo_code是现有App我的页面的同值展示别名，不用于鉴权或推广归属 | 核心服务 |
| `PUT /api/saydian-app/v2/members/me` | 修改本人资料 | member | Profile：nickname、head_portrait/avatarUrl、sex/gender、birthday、height/heightCm、weight/weightKg；仅提交需修改字段 | Profile | 核心服务 |
| `GET /api/saydian-app/v2/members/me/goals` | 活动目标 | member | 无请求体 | {steps,distanceMeters,caloriesKcal}；未知为 null | 核心服务 |
| `PUT /api/saydian-app/v2/members/me/goals` | 保存活动目标 | member | {steps,distanceMeters,caloriesKcal}；缺省字段置 null，客户端应提交完整目标 | 活动目标 | 核心服务 |
| `GET /api/saydian-app/v2/notifications` | 消息列表 | member | query:page?，query:pageSize?，query:product?；page 默认 1；pageSize 默认 30 | 分页消息 | 核心服务 |
| `GET /api/saydian-app/v2/notifications/unread-count` | 未读数 | member | query:product?；无请求体 | {count} | 核心服务 |
| `GET /api/saydian-app/v2/notifications/preferences` | 读取通知偏好 | member | 无请求体 | {transactionalEnabled,marketingEnabled,updatedAt}；营销通知默认关闭 | 核心服务 |
| `PATCH /api/saydian-app/v2/notifications/preferences` | 修改通知偏好 | member | {transactionalEnabled?,marketingEnabled?}；至少提交一项 | 保存后的通知偏好；业务必要通知与营销通知分开 | 核心服务 |
| `GET /api/saydian-app/v2/notifications/:id` | 消息详情 | member | path:id，query:product?；id=消息 UUID | Notification；V2 GET 不标记已读 | 核心服务 |
| `POST /api/saydian-app/v2/notifications/:id/read` | 标记消息已读 | member | path:id；id=消息 UUID/eventId | {read:true}；仅本人消息 | 核心服务 |
| `POST /api/saydian-app/v2/notifications/push-installations` | 登记推送安装 | member | PushInstallation：installationId、platform、registrationId、appVersion、buildNumber；字段别名见调用手册 | 安装记录；登记不等于推送成功 | 推送供应商（登记可独立使用） |
| `DELETE /api/saydian-app/v2/notifications/push-installations/:installationId` | 撤销本人推送安装 | member | path:installationId；installationId=安装标识 | 撤销结果 | 核心服务 |
| `GET /api/saydian-app/v2/health/sleep-reports/availability` | 检查 Say Ring 睡眠AI分析是否可用 | member | 本人登录 | 独立sleepAiEnabled开关、已配置且匹配告知供应商的AI、Worker与专属说明共同决定available；checks及unavailableReasons区分各项条件；返回say_ring_sleep_analysis授权，不读取HealthProfile或回显凭据 | 既有AI与已核对说明；未真实调用不代表供应商联调通过 |
| `POST /api/saydian-app/v2/health/sleep-reports/analysis-consent` | 单独同意或撤回 Say Ring 睡眠 AI 分析 | member | granted:boolean；同意时version须匹配当前已发布say_ring_sleep_analysis；本人登录 | 返回当前analysisConsent；只修改本人的Say Ring睡眠ConsentRecord，不改Health App的HealthProfile授权；撤回后禁止新生成和生成中结果发布，不删除既有报告 | 核心服务 |
| `GET /api/saydian-app/v2/health/sleep-reports` | 查询精确睡眠快照的AI报告 | member | query:sdkDate，query:sourceKey，query:sourceHash；sdkDate、sourceKey和sourceHash；后两者为64位SHA256 | {report:睡眠报告或null}；只返回本人同日期/设备来源/内容快照，READY且真实生成时才有AI sleepScore；不将设备评分替换为AI评分；兼容可选 generationAttempts 和 progressMessage，等待重试仍为 queued，失败为 failed；只读刷新不触发上传或重试 | 核心服务 |
| `POST /api/saydian-app/v2/health/sleep-reports` | 上传已同意的睡眠汇总并创建AI睡眠报告 | member | SleepReportInput：sdkDate、timezone、sourceKey、totalSeconds、可选阶段/清醒/未知/未佩戴秒数、deviceScore、wakeCount、sessions[{kind,startAt,endAt,asleepSeconds}]；严格字段白名单，不接收原始分段或联系方式 | reportType=sleep的报告，重复快照复用；本功能不扣普通健康报告次数，不创建付款；无数据/阶段合计不一致/未授权/未配置明确失败 | Say Ring睡眠AI当前单独同意；第三方收到去标识化汇总，AI评分非临床量表；生产验收独立记录 |
| `GET /api/saydian-app/v2/health/profile` | 会员健康档案 | member | header:accept-language?；默认汇总近 30 天有效记录。可用 Accept-Language 选择已发布的分析说明，缺少该语言文档时尝试账号语言和英文。 | 返回健康数据完整度、指标摘要、设备、预警数和分析同意状态。analysisConsent 的 availableVersion 和 document 可以为空。 | 核心服务 |
| `POST /api/saydian-app/v2/health/profile/analysis-consent` | 设置健康AI分析单独同意 | member | header:accept-language?；包含 granted、version 和可选的 locale。未提供 locale 时按 Accept-Language、账号语言及英文查找说明。version 必须匹配当前已审核发布的说明。撤回使用 granted=false。 | 返回同意或撤回状态。缺少已审核发布的说明时无法授予，撤回后不能生成新报告。 | 核心服务 |
| `GET /api/saydian-app/v2/health/reports/eligibility` | 检查详细报告生成条件 | member | 无请求体；默认近30天 | 至少3个自然日的有效记录、缺失说明、可用次数和同意要求 | 核心服务 |
| `GET /api/saydian-app/v2/health/reports` | 健康报告历史 | member | 无请求体 | 本人最多100份报告；已生成报告可重复查看 | 核心服务 |
| `POST /api/saydian-app/v2/health/reports` | 创建健康报告请求 | member | 无请求体；数据不足时不创建支付单 | 报告预览及needsPayment；有次数时进入队列 | 核心服务 |
| `GET /api/saydian-app/v2/health/reports/:id` | 健康报告状态与免费概览 | member | path:id；id=报告UUID | 报告状态、数据区间和免费概览；不含付费正文 | 核心服务 |
| `GET /api/saydian-app/v2/health/reports/:id/full` | 查看已解锁详细健康报告 | member | path:id；id=报告UUID | AI标识、证据索引、局限及详细内容；非诊断 | 核心服务 |
| `GET /api/saydian-app/v2/health/reports/:id/export` | 按需导出详细健康报告 | member | path:id；id=已解锁且生成完成的报告UUID | application/pdf文件流；不长期重复保存PDF | 报告字体服务 |
| `POST /api/saydian-app/v2/health/reports/:id/retry` | 重试失败的报告 | member | path:id；id=报告UUID；国际必须仍同意当前已审health_ai_analysis版本 | 重新排队后的报告；撤回授权/文档未发布/版本过期拒绝入队；生成失败时次数已返还 | AI供应商 |
| `GET /api/saydian-app/v2/ring/capabilities` | 按App读取戒指新功能开关 | public | query:product?，query:clientRevision?；product=say-ring/saydian-app-cn，省略保持Say Ring；CN需clientRevision=cn-ring-v1 | Say Ring保留{sharing,care,firmware}；CN另含product、productSharePage（商城标题页是否可用）、clientUpgradeRequired，未升级客户端不开放 | 中国站开关；CN不开放固件；分享/邀请/消息接口同样按query product隔离，身份与健康授权仍沿用原账号 |
| `POST /api/saydian-app/v2/ring/shares/open` | 匿名读取分享快照 | public | query:product?；{token} | {snapshot,expiresAt,sharerName,projectNames,titleRef} | 7天有效；标题引用来自分享令牌摘要，只用于 H5 标题 |
| `POST /api/saydian-app/v2/ring/shares/respond` | 访客选择预设回应 | public | query:product?；{token,kind,visitor:UUID} | {ok} | 分享有效期、访客去重；每条新回应创建一条分享者通知 |
| `POST /api/saydian-app/v2/ring/shares/member-response` | 会员选择署名或匿名回应 | member | query:product?；{token,kind,named} | {ok} | 署名校验双方关爱关系 |
| `POST /api/saydian-app/v2/ring/shares` | 确认并创建固定分享 | member | query:product?；{token,confirmed:true,snapshot:{kind,date,fields,note}} | {id,expiresAt} | 会员归属、字段白名单 |
| `GET /api/saydian-app/v2/ring/shares` | 查询自己的分享与回应 | member | query:history?，query:before?，query:product?；history=true含过期记录；before可选本人的分享UUID | {entries,nextBefore} | 已有调用默认仅返回有效分享 |
| `GET /api/saydian-app/v2/ring/shares/:id` | 查看本人一条分享的完整回应 | member | path:id，query:before?，query:product?；分享UUID；before可选上一页游标 | {share,reactions:[{kind,name,createdAt}],nextBefore} | 按分享归属鉴权，含过期链接的回应 |
| `DELETE /api/saydian-app/v2/ring/shares/:id` | 撤回本人的分享 | member | path:id，query:product?；无 | {ok} | 立即移除匿名读取权限 |
| `POST /api/saydian-app/v2/ring/care/invitations/preview` | 查看一次性关爱邀请 | public | query:product?；{code} | {inviterName,expiresAt} | 邀请码与48小时有效期 |
| `POST /api/saydian-app/v2/ring/care/invitations` | 创建关注对方的邀请 | member | query:product?；无 | {id,code,expiresAt} | 当前会员 |
| `GET /api/saydian-app/v2/ring/care/invitations` | 查看本人待接受的邀请 | member | query:product?；无 | {entries} | 当前会员 |
| `DELETE /api/saydian-app/v2/ring/care/invitations/:id` | 撤销尚未领取的邀请 | member | path:id，query:product?；无 | {ok} | 邀请者校验 |
| `POST /api/saydian-app/v2/ring/care/invitations/accept` | 接受一次性邀请 | member | query:product?；{code,confirmed:true,metrics:[]} | {relationshipId} | 在事务内校验领取者与授权范围 |
| `GET /api/saydian-app/v2/ring/care/greetings` | 前台新问候检查 | member | query:after?，query:product?；after可选时间 | {cursor,entries} | 只读近期问候及关系设置 |
| `GET /api/saydian-app/v2/ring/care/:id/messages` | 查看亲友消息 | member | path:id，query:before?，query:product?；before可选消息UUID | {messages,muted,blocked,canUnblock} | 当前有效关系、分页 |
| `POST /api/saydian-app/v2/ring/care/:id/messages` | 发送问候、近况或语音 | member | path:id，query:product?；{messageId,kind,keepQuiet,attachment?,audio?} | 保存后的消息 | 当前有效关系、消息去重 |
| `GET /api/saydian-app/v2/ring/care/:id/messages/:message/audio` | 读取一条私有语音 | member | path:id，path:message，query:product?；无 | audio/wav | 逐次检查当前有效关系 |
| `DELETE /api/saydian-app/v2/ring/care/:id/messages/:message` | 删除自己的消息 | member | path:id，path:message，query:product?；无 | {ok} | 作者校验 |
| `POST /api/saydian-app/v2/ring/care/:id/messages/:message/report` | 举报亲友消息 | member | path:id，path:message，query:product?；无 | {ok} | 当前有效关系 |
| `PUT /api/saydian-app/v2/ring/care/:id/settings` | 更改亲友静音或屏蔽 | member | path:id；{muted?,blocked?} | {muted,blocked} | 本人设置、现有关系 |
| `GET /api/saydian-app/v2/ring/care/:id/goals` | 查看亲友本周散步进度 | member | path:id；无 | {week,today,members,activityAvailable} | 共同进度及本人已同步活动是否可用 |
| `PUT /api/saydian-app/v2/ring/care/:id/goals` | 设置散步目标或打卡 | member | path:id；{week,target?}、{week,paused?}或{week,day,source} | 更新后的共同进度 | 本周校验及同日去重；活动打卡检查本人已同步有效数据 |
| `POST /api/saydian-app/v2/ring/firmware/lookup` | 按精准型号核验固件目录 | member | query:product?；{platform,transport,model,hardware,fromVersion,appBuild,packageModel}；旧客户端未传包型号时无可用包 | {available,payload?,signature?}；已签名清单包含packageModel | 型号和原厂包匹配，确切硬件、版本与文件摘要均已验收 |
| `GET /api/saydian-app/v2/ring/firmware/packages/:id` | 下载已启用的原厂固件 | member | path:id，query:product?；无 | 校验后的固件文件 | 会员、签名目录与包匹配 |
| `GET /api/saydian-app/v2/sayheath/legal` | Product-specific reviewed terms and privacy version required to sign in | public | 无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/public/privacy` | Published English product privacy page | public | 无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/public/terms` | Published English product terms | public | 无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/public/support` | Public support form | public | 无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/public/support` | Deliver bounded support request with reply contact | public | 无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/public/account-deletion` | Public shared-account deletion guide | public | 无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/sign-in` | Email/password authentication with current SayHeath legal consent | public | 无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/register` | Register US account with current SayHeath legal consent | public | 无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/policy` | Short-lived version and account-specific feature permissions | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/permission` | Give or withdraw consent for one versioned feature | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/captures` | Issue owner/device-bound ticket before starting a new measurement | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/captures/:id/reading` | Save an authorized new measurement and return its canonical receipt | member | header:authorization，path:id；无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/captures/:id` | Read back one previously received measurement under its owner and current permission | member | header:authorization，path:id；无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/readings` | Read only SayHeath sensor records owned by this member | member | header:authorization，query:feature，query:cursor?；无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/activity` | Read permitted activity and sleep summaries only | member | header:authorization，query:cursor?；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/activity` | Store a validated activity or sleep day summary | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/sayheath/family` | List only SayHeath invitations for current member | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/family` | Offer activity and/or sleep to a named account | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/family/:id/:action` | Accept, change, end or read a product-specific share | member | header:authorization，path:id，path:action；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/sign-out` | Revoke the isolated session | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/v2/sayheath/delete-account` | Request deletion of the shared user account after explicit confirmation | member | header:authorization；无请求体 | 对象 | 核心服务 |
| `GET /api/saydian-app/v2/support/online-config` | Say Ring 客服能力 | public | header:accept-language?，query:product?；Accept-Language；无鉴权 | {product,enabled,whatsapp}；WhatsApp 仅英文且后台开启时可见 | 核心服务 |
| `GET /api/saydian-app/v2/support/faq` | 已发布客服 FAQ | public | header:accept-language?，query:q?，query:offset?，query:language?；language、q 和 offset 可选；首批按所选语言，英文无内容时回退原文；后续使用响应的 locale | {items,locale,nextOffset}；只查绑定分类中当前已发布的 Say Ring 或通用文章 | 核心服务 |
| `GET /api/saydian-app/v2/support/faq/:id` | 客服参考文章 | public | path:id；id=文章 UUID | 已发布且在客服分类或指南范围内的文章；其他 404 | 核心服务 |
| `POST /api/saydian-app/v2/support/guest` | 创建访客客服会话 | public | header:accept-language?，query:product?；无需账号；Accept-Language；有频率限制 | {token,expiresAt,conversation}；令牌只允许访问对应的访客会话 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations` | 打开客服会话 | member-or-support-guest | header:accept-language?；会员或访客令牌；Accept-Language | 有未结束会话时复用，同一所有者重复打开不会新增 | 核心服务 |
| `GET /api/saydian-app/v2/support/conversations` | 客服历史会话 | member-or-support-guest | query:before?；会员或访客令牌；before=会话 UUID | {items,next}；仅本人已发送过消息的会话 | 核心服务 |
| `GET /api/saydian-app/v2/support/conversations/:id` | 客服会话与补读消息 | member-or-support-guest | path:id，query:after?，query:before?；after=已收序号，或 before=第一条旧消息序号；省略读取最近一页 | {conversation,messages,older}；私有、按序号递增 | 核心服务 |
| `GET /api/saydian-app/v2/support/conversations/:id/events` | 客服会话实时更新 | member-or-support-guest | path:id，query:after?；after=最后确认序号；Bearer，不接受 URL 中的令牌 | text/event-stream；snapshot 事件，断流使用 REST 游标补取 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/messages` | 发送客服文字 | member-or-support-guest | path:id；{clientMessageId:UUID,body,aiAllowed?:boolean} | 提交事务后返回消息；同一消息编号及内容重试幂等 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/attachments` | 发送私有客服图片 | member-or-support-guest | path:id，file:file；multipart：file、clientMessageId、body可选；JPG、PNG、WebP，限制5 MB | 提交事务后返回消息及附件编号；图像重新编码，转人工处理 | 核心服务 |
| `GET /api/saydian-app/v2/support/conversations/:id/attachments/:attachmentId` | 读取私有客服图片 | member-or-support-guest | path:id，path:attachmentId；id+attachmentId；只能随会话授权读取 | image/jpeg；不允许缓存或公开分享 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/read` | 更新会员或访客已读位置 | member-or-support-guest | path:id；{seq}；只允许向前 | {read:true} | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/handoff` | 转人工客服 | member-or-support-guest | path:id；仅会话所有者 | 等待接待状态；撤销待处理 AI 回答 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/claim` | 显式关联单个访客会话 | member | path:id；{guestToken}；须同时提供当前会员令牌和访客凭据 | 只转移指定会话，访客凭据失去对该会话的访问 | 核心服务 |
| `POST /api/saydian-app/v2/support/conversations/:id/diagnostic` | 访客附加连接摘要 | member-or-support-guest | path:id；仅该会话的访客，显式选择；诊断协议 v2 | {accepted:true}；仅该会话内最近一份 | 核心服务 |
| `GET /api/saydian-app/v2/support/weather` | 手机当前位置天气预报 | public | query:lat?，query:lon?；公开 GET；query lat=-90..90、lon=-180..180；服务端按两位小数网格取预报，不接收会员标识 | {source,sourceUrl,licenseUrl,updatedAt,timeseries}；MET Norway 预报及来源/CC BY 4.0 标注；无有效数据返回503，不生成虚构天气 | 固定 MET Norway Locationforecast HTTPS；按 Expires 缓存并以 Last-Modified 条件刷新 |
| `GET /api/saydian-app/v2/support/config` | 客服配置 | public | 无请求体 | 客服配置或未配置状态 | 核心服务 |
| `GET /api/saydian-app/v2/support/app-display` | 读取产品独立显示开关 | public | query:product?，query:platform?；query product=say-ring\|saydian-app-cn；可选platform=ios；公开接口，禁止其他产品标识 | 保留{product,hideAi,sleepAiEnabled?}；saydian-app-cn所有平台返回独立cn_health_display/cn_module_display对应readOnlyHealth/moduleVisibility和sleepAiEnabled；仅say-ring+ios增加platform:'ios',readOnlyHealth:{schemaVersion:1,validForSeconds:300,metrics:{heart_rate,hrv,blood_oxygen,body_temperature,stress}}及同级moduleVisibility:{schemaVersion:1,validForSeconds:300,modules:{health_library,mall}}；独立公开设置/严格布尔，缺失无效或模块读取失败关闭；不向五项metrics加入新键；Cache-Control:no-store；客户端独立租约，失败/过期隐藏，不持久缓存 | 普通产品/platform显示；所有用户同配置，不识别审核身份；不授予上传/测量/购买/支付/医疗/AI权限；其他产品/旧请求不变 |
| `GET /api/saydian-app/v2/support/app-update` | App 下载与更新配置 | public | query:product?；统一接口：不传product读取原赛电app_update；product=saydian-global读取Health的global_app_update；product=say-ring读取say_ring_app_update；product=saydian-app-cn读取cn_app_update | DownloadManifest v1；Android/iPhone/HarmonyOS各一项，coming_soon无destination；iPhone可附pendingReason=review表示等待审核，不提供安装链接；Health、Say Ring及简体中文版均支持三平台；中文版强制product=saydian-app-cn及独立包路径，iOS支持App Store/TestFlight、鸿蒙支持HAP或市场链接；逐项保留独立版本，未开放时无链接；Health与Say Ring强制realm=global及逐项独立packageId；Android/HarmonyOS支持同源直包或HTTPS应用市场链接；Android可附markets:[{name,url}]（最多20个，名称1–40字、HTTPS地址最多500字、禁止凭据和重复链接），按配置顺序显示，待开放时保留配置但隐藏入口；无公开配置404 | 核心服务 |
| `GET /api/saydian-app/v2/support/sport-map-config` | Say Ring 运动地图状态 | public | 无请求体；不返回高德密钥 | {provider:'amap',configured:boolean}；仅国际 Say Ring 地图已公开、启用且密钥存在时为 true | 核心服务 |
| `POST /api/saydian-app/v2/support/sport-route-map` | Say Ring 高德运动轨迹图 | member | 会员令牌；{points:[{latitude,longitude}]}，2–80 个 GPS 坐标点 | 高德静态地图图片流；仅授权会员、已公开且配置密钥时可用；不返回密钥，失败不回退为伪地图 | 高德 Web 服务坐标转换与静态地图 API |
| `GET /api/saydian-app/v2/support/app-package/:fileName` | 赛电、Health 与 Say Ring 公开安装包 | public | path:fileName；fileName=后台上传返回的不可变 APK/HAP 文件名；仅接受安全文件名及对应产品安装包用途的 ACTIVE 文件 | 安装包原始文件流，含 Content-Length、ETag 和 nosniff | 已配置对象存储 |
| `POST /api/saydian-app/v2/support/feedback` | 提交反馈 | member | {content:5–2000字符,category?,contact?:最多100字符,attachments?:本人文件ID数组最多6项} | {id,status} | 核心服务 |
| `GET /api/saydian-app/v2/support/sync-diagnostics/config` | Say Ring 首次连接诊断策略 | member | query:product?；会员令牌；product=say-ring | {schemaVersion:1,acceptedSchemaVersions:[1,2,3],product,supported,automatic:false,firstConnectionOnly:true,maximumFirstConnectionReports:1,...兼容限频字段}；后续连接不再采集，既有健康同步不变 | 核心服务 |
| `POST /api/saydian-app/v2/support/sync-diagnostics` | 提交新账号唯一首次连接摘要 | member | 会员令牌；SyncDiagnosticReport v1/v2/v3，mode:first_connection、匹配已准许connectionId，严格白名单、4096字节/16阶段；系统数字版本、App版本、固定状态与数量，v2 可补充受限手机环境字段；v3 仅首次报告可选readEvidence：逐指标请求/数据包/协议条目/解码/有效/过滤计数、解码是否观察、校时发送状态（不代表ACK）、已实际读取的监测开关，固定枚举和限幅计数，不包含健康数值/地址/日志/凭据 | {accepted,reportId,duplicate?,reason?}；每账号仅一份不可变摘要，相同ID同内容幂等；后续新报告和旧automatic/manual/recovery拒绝保存；仅重试首次待传摘要，不改变健康同步或初始化 | 核心服务 |
| `POST /api/saydian-app/v2/support/sync-diagnostics/first-connection` | 申请新账号首次连接摘要资格 | member | 会员令牌；{product:say-ring,connectionId:UUIDv4,firstBindingOperationId?:既有首绑操作UUIDv4}；拒绝额外字段 | {accepted,connectionId,reason?}；锁定认证会员，终生绑定历史含已解绑；每账号只准一个采集ID。既有真实clear-issued回执仅用于读取资格竞态核验，不发出新的清空授权；未知或冲突不放行 | 核心服务 |
| `POST /api/saydian-app/v2/files/say-ring-avatar` | Say Ring 上传头像 | member | file:file；会员令牌；multipart file，JPEG/PNG/WebP，最大 10 MiB；仅国际环境 | {id,url,sha256,byteSize}；URL 与现有头像接口一致 | Say Ring 专用服务器持久目录；开关关闭时沿用原头像存储 |
| `POST /api/saydian-app/v2/files` | 上传图片 | member | file:file，query:purpose?；multipart file；purpose=avatar/feedback；最大 10 MiB；JPEG/PNG/WebP | {id,url,...} | 私有对象存储 |
| `POST /api/saydian-app/v2/files/ecg` | 上传 ECG 压缩文件 | member | file:file；multipart file + sha256；最大 25 MiB；gzip；先上传再提交 HealthBatch 引用 | ECG 对象键和摘要；原始波形非公开 | 私有对象存储 |
| `GET /api/saydian-app/v2/files/:id/image` | 公开商品图片轻量版本 | public | path:id，query:width，header:if-none-match；id为公开admin-content图片UUID；width必填，仅160/480/960/1440；If-None-Match可选 | WebP图片原比例缩小不放大；ETag/304及24小时浏览器缓存；不存在或私有图片404 | 只允许ACTIVE、无会员所有者的admin-content；原图接口不变；不代理外部URL；处理并发/输入像素/字节与缓存有界 |
| `GET /api/saydian-app/v2/files/:id` | 获取公开头像 | public | path:id；id=文件 UUID；仅 ACTIVE 且 purpose=avatar 或 admin-content 的文件 | 原始文件流，不包裹 JSON；反馈/ECG 不可经此接口下载 | 原有对象存储或 Say Ring 专用服务器持久目录 |

## 管理后台接口（226）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/saydian-app/admin/v1/integrations/email_otp/test` | 测试企业微信邮箱投递 | admin: SUPER_ADMIN, INTEGRATION_ADMIN | {recipient:单个有效邮箱}；仅超级管理员/集成管理员；每IP每分钟3次 | {submitted:true,deliveryVerified:false}只表示SMTP受理，不代表收件箱已收到；不生成登录验证码、不自动开放登录 | 已保存启用的email_otp/wecom_smtp配置；发件账号及客户端密码；保留投递验收关闭时可测试 |
| `GET /api/saydian-app/admin/v1/health-reports/availability` | 检查会员AI健康报告生成条件 | admin: SUPER_ADMIN, HEALTH_AUDITOR | query:memberId；memberId=国际会员UUID；限SUPER_ADMIN/HEALTH_AUDITOR | {canGenerate,reasons:[{code,message}],period,validRecordCount,distinctDays,minimumDistinctDays,consentRequired,memberConsentBypass,availableCredits,latestReport}；SUPER_ADMIN后台生成不以会员App同意为前置，HEALTH_AUDITOR仍须当前同意；未知条件不伪装可用；不返回密钥，不探测外部服务 | 有效数据、报告次数、已配置AI和未暂停Worker；审核员另需会员当前同意 |
| `POST /api/saydian-app/admin/v1/health-reports` | 后台申请生成或复用AI健康报告 | admin: SUPER_ADMIN, HEALTH_AUDITOR | {memberId:UUID,idempotencyKey:8–160字符}；不创建付款；每次请求服务端复核条件 | {report:{id,status,period,dataCompleteness,freePreview,aiGenerated,aiLabel,generatedAt,createdAt,needsPayment},reused}；SUPER_ADMIN可绕过会员App同意且审计memberConsentBypassed=true，HEALTH_AUDITOR不可绕过；状态小写；会员级锁与同事务报告/扣次/Outbox/审计；同会员同键重放，失败409 health_report_unavailable | 已满足availability条件；第三方真实运行需独立验收 |
| `GET /api/saydian-app/admin/v1/health-reports/:id` | 后台查看健康报告进度和结果 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:id；id=国际健康报告UUID；限SUPER_ADMIN/HEALTH_AUDITOR | 报告结构+memberId；READY加content:{overview,trends:[{metric,text}],suggestions,limitations}和limitations；FAILED仅安全提示；返回前强制HEALTH_REPORT_READ审计，未完成不返回正文 | 报告队列与读取审计；AI结果仅供健康管理参考 |
| `PATCH /api/saydian-app/admin/v1/health-reports/:id` | 超级管理员复核并编辑已生成健康报告 | admin: SUPER_ADMIN | path:id；id=报告UUID；仅SUPER_ADMIN；{content:{overview,trends:[{metric,text}],suggestions,limitations},expectedUpdatedAt}；指标、顺序和证据ID不可修改 | 更新后的报告正文；使用乐观锁，版本冲突返回409；HEALTH_REPORT_UPDATE审计只保存内容散列和变更章节，不保存报告正文 | 已生成READY报告；内容仅供日常健康管理参考 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/availability` | 会员大屏入口状态 | admin: SUPER_ADMIN, HEALTH_AUDITOR | 无 | {enabled}；默认关闭 | SUPER_ADMIN/HEALTH_AUDITOR |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/profile` | 检查大屏必填资料 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId；会员 UUID | 缺项、已有资料、可否补全 | 当前角色和归属校验、访问审计 |
| `POST /api/saydian-app/admin/v1/member-health-analysis/:memberId/profile` | 保存会员大屏基本资料 | admin: SUPER_ADMIN | path:memberId；补全缺项；编辑已有资料需 expectedRevision。身高选填 | 已保存资料与缺项 | 仅超级管理员 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId` | 会员健康大屏聚合 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，query:days；memberId=会员UUID；days=7/30/90 | HealthScreenResponse：资料、完整序列、覆盖、评分依据及版本、AI任务；no-store | 当前管理员权限与访问审计；功能开关 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/updates` | 检查会员指标更新 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，query:days；memberId；days=7/30/90 | 分组计数、更新时间；不返回测量值；可见页面每10秒检查 | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/references` | 手动参考测量历史 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，query:cursor；memberId；cursor可选 | 每页50条，包含撤销历史；来源由录入者声明；no-store | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `POST /api/saydian-app/admin/v1/member-health-analysis/:memberId/references` | 追加手动参考测量 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId；metric、measuredAt含时区、unit、values、method、context、requestKey | 幂等追加参考值；不修改原始HealthRecord或设备；不自动调用AI | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `POST /api/saydian-app/admin/v1/member-health-analysis/:memberId/references/:referenceId/void` | 撤销参考测量 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，path:referenceId；memberId、referenceId；reason需5至200字 | 保留历史和首次撤销理由；后续聚合排除；不覆盖历史分析快照 | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/records` | 大屏测量记录分页 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，query:*；memberId；days、metric、cursor；审核员必填reason至少5字 | {items,nextCursor}；每页50；测量时间倒序；安全来源和质量字段；no-store | 逐次鉴权和访问审计 |
| `POST /api/saydian-app/admin/v1/member-health-analysis/:memberId/analyses` | 创建或复用独立大屏分析 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId；{days,inputDigest:SHA256,requestKey:UUID} | MemberAnalysisResult；会员级锁；相同输入复用；扣次和Outbox同事务；no-store | 当前权限、授权和次数；超级管理员审计绕过 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/cardiovascular/profile` | 读取心血管风险资料 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId；无请求体 | CardiovascularProfile；四项资料、版本及编辑权限；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计 |
| `PATCH /api/saydian-app/admin/v1/member-health-analysis/:memberId/cardiovascular/profile` | 保存心血管风险资料 | admin: SUPER_ADMIN | path:memberId；{answers:{smoking,diabetes,treated,priorCvd},expectedRevision}；答案为布尔值或 null | CardiovascularProfile；并发修改返回409 | 中国站心血管报告开关、当前大屏访问及归属权限、审计；仅会员本人和超级管理员可修改 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/cardiovascular/risk-age` | 获取 Framingham 心血管风险评估 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，query:*；days=7/30/90；pressureKey 可选；选用气泵手表时可传 restingConfirmed=true；20～29岁须明确cancerHistory=false后计算30年风险，未知不估算 | CardiovascularView；风险、年龄区间、血压依据、缺项、报告状态、摘要与生成资格；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；确定性计算，不调用模型 |
| `POST /api/saydian-app/admin/v1/member-health-analysis/:memberId/cardiovascular/reports` | 生成或复用 AI 心血管报告 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId；{days,inputDigest,requestKey,pressureKey?,restingConfirmed?,cancerHistory?}；年轻模型需与当前评估回答一致 | CardiovascularReport；同摘要复用，失败返还；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；当前健康 AI 授权和报告次数 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/cardiovascular/reports/:reportId` | 查询 AI 心血管报告 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，path:reportId；reportId=报告UUID | CardiovascularReport；READY 才包含正文和证据；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；读取前复核当前授权 |
| `GET /api/saydian-app/admin/v1/member-health-analysis/:memberId/analyses/:id` | 大屏分析状态与结果 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:memberId，path:id；memberId、id均UUID | MemberAnalysisResult；READY才含正文；no-store | 读取前重新鉴权、核对授权并审计 |
| `GET /api/saydian-app/admin/v1/health-score-rules` | 评分规则版本及大屏开关 | admin: SUPER_ADMIN, HEALTH_AUDITOR | 无 | {enabled,cardiovascularEnabled,items}。最多 100 版 | SUPER_ADMIN/HEALTH_AUDITOR |
| `POST /api/saydian-app/admin/v1/health-score-rules` | 保存评分草稿 | admin: SUPER_ADMIN | {id?:UUID,rules?:HealthScoreRules}；缺省生成空阈值草稿 | 规则版本；已发布不可改写 | SUPER_ADMIN；保存审计 |
| `POST /api/saydian-app/admin/v1/health-score-rules/settings` | 健康大屏开放开关 | admin: SUPER_ADMIN | {enabled:boolean} | {enabled}；与规则发布独立 | SUPER_ADMIN；变更审计 |
| `POST /api/saydian-app/admin/v1/health-score-rules/:id/publish` | 审核发布评分版本 | admin: SUPER_ADMIN | path:id；id=规则UUID；{reviewed:true,expectedUpdatedAt:ISO时间} | 规则版本；并发更新校验；旧版本转历史 | SUPER_ADMIN；发布审计 |
| `POST /api/saydian-app/admin/v1/health-score-rules/cardiovascular-settings` | 设置中国站心血管报告入口 | admin: SUPER_ADMIN | {enabled:boolean} | {enabled} | 仅超级管理员。遵守业务维护开关，保留变更审计 |
| `POST /api/saydian-app/admin/v1/health-score-rules/:id/preview` | 预览已保存规则 | admin: SUPER_ADMIN | path:id；id=规则UUID，days为7/30/90，选择memberId或sample=adult_sleep | {preview:true,score}，合成样本不读取会员资料，no-store | SUPER_ADMIN，预览写审计 |
| `GET /api/saydian-app/admin/v1/support-chat/queues` | 客服队列 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | query:filter?，query:before?；filter=waiting/mine/closed/ai，before=会话UUID | {items,next}；包含未读标记 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/queues/events` | 客服队列实时状态 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | query:filter?；filter=waiting/mine/closed/ai；后台令牌 | text/event-stream，定期重新校验后台令牌 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/agents` | 可转接客服 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | 需客服角色 | [{id,displayName}]；仅启用且具有客服权限 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/config` | 读取客服配置 | admin: SUPER_ADMIN, APP_OPERATIONS | 超级管理员或运营 | 启用状态、WhatsApp、双语 FAQ 分类和已选设备指南分类 | 核心服务 |
| `PUT /api/saydian-app/admin/v1/support-chat/config` | 更新客服配置 | admin: SUPER_ADMIN, APP_OPERATIONS | 启用状态、WhatsApp 开关与官方号码/链接、双语 FAQ 分类与设备指南分类UUID | 校验已启用的分类和 FAQ 语言；记录后台操作 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/conversations/:id` | 后台读取客服会话 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id，query:after?，query:before?；id；after 或 before 序号 | {conversation,messages,older} | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/conversations/:id/events` | 后台实时读取客服会话 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id，query:after?；id，after=已确认序号 | text/event-stream；对后台角色与会话重新校验 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/conversations/:id/diagnostics` | 查看会话手机与连接信息 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id；id=会话UUID | 会话关联的有界诊断摘要，记录查看审计 | 核心服务 |
| `POST /api/saydian-app/admin/v1/support-chat/conversations/:id/messages` | 人工回复 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id；{clientMessageId:UUID,body}；只允许当前接待人 | 提交后返回消息；会员同时生成一条账号通知 | 核心服务 |
| `POST /api/saydian-app/admin/v1/support-chat/conversations/:id/attachments` | 人工回复图片 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id，file:file；multipart：file、clientMessageId、body可选；只允许当前接待人 | 私有图片消息，提交后才返回确认 | 核心服务 |
| `GET /api/saydian-app/admin/v1/support-chat/conversations/:id/attachments/:attachmentId` | 后台读取私有客服照片 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id，path:attachmentId；id+attachmentId；限客服角色 | image/jpeg；private, no-store | 核心服务 |
| `POST /api/saydian-app/admin/v1/support-chat/conversations/:id/read` | 后台更新已读位置 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id；{seq}；仅当前接待人可消除未读 | {read:boolean} | 核心服务 |
| `POST /api/saydian-app/admin/v1/support-chat/conversations/:id/transition` | 接入、转接或结束在线客服 | admin: SUPER_ADMIN, CUSTOMER_SERVICE, APP_OPERATIONS | path:id；{action:accept/transfer/close,assignee?:UUID\|null}；转接及结束须已接待 | 会话状态；接入时立即停止该会话的 AI | 核心服务 |
| `POST /api/saydian-app/admin/v1/auth/login` | 后台登录 | public | JSON {username,password} | AdminSession；不能与 App Token 混用 | 核心服务 |
| `GET /api/saydian-app/admin/v1/us-migration/inventory` | 美国迁移脱敏候选清单 | admin: SUPER_ADMIN | query:page?；page从1开始，每页100；仅SUPER_ADMIN | 协议来源、共享/无法归属标记、关联数量；approved恒为false，无迁移副作用 | 北京源库只读快照；迁移须单独核对 |
| `POST /api/saydian-app/admin/v1/content-images` | 上传后台文章或协议图片 | admin: SUPER_ADMIN, CONTENT_EDITOR | file:file；multipart/form-data字段file；JPG/PNG/WebP，文件签名须匹配，单张不超过10MB；仅SUPER_ADMIN/CONTENT_EDITOR | {id,url,sha256,byteSize}；url为当前部署公开文件地址，不返回对象存储密钥 | 已配置对象存储 |
| `POST /api/saydian-app/admin/v1/commerce-images` | 上传商城商品或SKU图片 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | file:file；multipart/form-data字段file；JPG/PNG/WebP，文件签名须匹配，单张不超过10MB；仅SUPER_ADMIN/COMMERCE_OPERATIONS | {id,url,sha256,byteSize}；url可保存到商品封面、相册或SKU图片字段，不返回对象存储密钥 | 已配置对象存储 |
| `POST /api/saydian-app/admin/v1/app-packages` | 上传赛电、Health 或 Say Ring 安装包 | admin: SUPER_ADMIN, APP_OPERATIONS | file:file，query:platform，query:product?；platform=android/harmonyos；product=saidian/saydian-global/say-ring，省略时兼容默认say-ring；multipart/form-data字段file；APK/HAP 不超过128MB；仅SUPER_ADMIN/APP_OPERATIONS | {fileName,url,sizeBytes,sha256}；按产品保存，赛电返回/api/地址，Health和Say Ring返回/global/api/地址；上传成功后仍需保存版本配置才发布 | 已配置对象存储 |
| `POST /api/saydian-app/admin/v1/app-packages/uploads` | 开始可重试的安装包上传 | admin: SUPER_ADMIN, APP_OPERATIONS | query:platform，query:product?；platform=android/harmonyos；product=saidian/saydian-global/say-ring/saydian-app-cn；JSON {requestId:UUIDv4,fileName,sizeBytes,sha256}；最大128MiB，同一管理员最多2个会话，全局最多4个，暂存总量限128MiB | {uploadId,chunkBytes:1048576,receivedBytes}；绑定管理员及产品，开始请求可幂等重试；未保存版本设置不发布 | SUPER_ADMIN/APP_OPERATIONS；单API实例临时会话，空闲15分钟失效 |
| `PUT /api/saydian-app/admin/v1/app-packages/uploads/:uploadId/parts/:offset` | 上传安装包片段 | admin: SUPER_ADMIN, APP_OPERATIONS | path:uploadId，path:offset，file:file；uploadId；offset为字节偏移；multipart字段file不超过1MiB；顺序上传，最后一个片段可较小 | {uploadId,chunkBytes,receivedBytes}；同一最近片段相同内容可幂等重试，乱序/越界拒绝 | SUPER_ADMIN/APP_OPERATIONS；仅原管理员可访问 |
| `POST /api/saydian-app/admin/v1/app-packages/uploads/:uploadId/complete` | 校验并完成安装包上传 | admin: SUPER_ADMIN, APP_OPERATIONS | path:uploadId；uploadId；全部片段到齐后合并，验证大小、ZIP头及原始SHA-256 | {fileName,url,sizeBytes,sha256}；10分钟内重复完成返回相同结果；上传完成仍需保存设置才发布 | SUPER_ADMIN/APP_OPERATIONS；复用原对象存储及文件用途，不改变下载清单 |
| `DELETE /api/saydian-app/admin/v1/app-packages/uploads/:uploadId` | 取消临时安装包上传 | admin: SUPER_ADMIN, APP_OPERATIONS | path:uploadId；uploadId；只能由原管理员取消 | {cancelled:true}；仅清理本功能的临时片段，不删除已经保存的安装包或版本 | SUPER_ADMIN/APP_OPERATIONS |
| `POST /api/saydian-app/admin/v1/auth/logout` | 后台退出 | admin | 无请求体 | {loggedOut:true} | 核心服务 |
| `GET /api/saydian-app/admin/v1/auth/me` | 当前后台身份和多角色 | admin | 无请求体 | {id,role,roles}；服务端每次请求检查实时角色，前端菜单仅权限提示 | 核心服务 |
| `GET /api/saydian-app/admin/v1/dashboard` | 运营概览 | admin | 无请求体 | 会员/健康/关爱/预警/反馈/积压数量；外部收款排除PARTNER_BALANCE，伙伴充值与商城成交额独立统计 | 核心服务 |
| `POST /api/saydian-app/admin/v1/members` | 超级管理员创建会员账号 | admin: SUPER_ADMIN | {mobile,password}；手机号按现有国内/国际规则规范化；密码至少8位且最多72个UTF-8字节；仅SUPER_ADMIN | {id,memberNo,mobile,nickname,status:ACTIVE,mobileVerified:true}；管理员代核实手机号，使用手表/戒指App与商城共享账号库及现有密码登录；不创建用户协议同意记录，App原有协议确认保持；重复手机号409且不覆盖旧账号，校验错误带固定errorKey | 用户与创建审计同事务；bcrypt成本12；审计不含手机号、密码或哈希；不创建设备绑定或健康测量值 |
| `GET /api/saydian-app/admin/v1/members` | 会员查询 | admin | query:search?，query:page?，query:pageSize?，query:partnerId?；search 查昵称/手机号/旧会员ID/数字memberNo，国际版另支持邮箱；page默认1；pageSize默认30最大100；partnerId可筛选伙伴UUID，none筛选未归属会员；统一账号库 | {items,total,page,pageSize}；已登录后台返回数字memberNo、完整手机号、头像、推广上级及积分余额，国际版另含emailMasked；使用对应服务的管理员会话与角色权限 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/profile` | 超级管理员读取会员编辑资料 | admin: SUPER_ADMIN | path:id；id=会员UUID；国内与国际版SUPER_ADMIN | 会员编号、头像、姓名/昵称、性别、出生日期、身高、体重、未脱敏手机号/邮箱、账号状态、推广上级、积分余额及独立验证状态；读取写入专门审计，不返回密码和健康记录 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/members/:id/profile` | 超级管理员编辑会员资料 | admin: SUPER_ADMIN | path:id；id=会员UUID；{nickname,avatarUrl?,gender:MALE\|FEMALE\|UNSPECIFIED,birthday?:YYYY-MM-DD,heightCm?:50..250,weightKg?:10..500,mobile?,email?,status:ACTIVE\|DISABLED,mobileVerified,emailVerified,referralEmployeeId?,newPassword?:8至72字节,expectedUpdatedAt}；身高体重可为空；国内手机号为11位，国际版须含国家区号；原本无联系方式的会员可编辑资料，已有联系方式的会员至少保留一项 | 原子更新 App 基本资料、联系方式验证状态、推广上级及可选新密码；联系方式、验证、账号状态或密码变化会注销会员现有会话，单独修改基本资料不会；重复联系方式409、过期版本409、注销流程会员409；编辑校验错误保留中文原因；专门审计只保存变更字段名和密码是否变更，不保存资料值、完整联系方式或密码 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/analysis-credits` | 查看会员 AI 分析剩余次数 | admin: SUPER_ADMIN | path:id；id=会员UUID；仅SUPER_ADMIN | {remainingCredits}；与会员健康大屏和心血管分析共用报告次数余额 | 核心服务 |
| `POST /api/saydian-app/admin/v1/members/:id/analysis-credit-adjustments` | 人工增加或扣减会员 AI 分析次数 | admin: SUPER_ADMIN | path:id；id=会员UUID；{delta:非零整数,reason:2至200字,idempotencyKey:UUID}；仅SUPER_ADMIN | {remainingCredits,repeated}；增加计入独立次数，扣减先用最早到期的有效权益，然后扣独立余额；余额不足、注销中或请求编号冲突返回409；流水和审计同事务 | 核心服务 |
| `POST /api/saydian-app/admin/v1/members/:id/points-adjustments` | 超级管理员调整会员积分 | admin: SUPER_ADMIN | path:id；id=会员UUID；{deltaCents:非零整数分,reason:2至200字,idempotencyKey:UUID}；单次绝对值不超过100万元 | 返回{userId,deltaCents,balanceCents,idempotent}；余额不可为负，生成会员积分流水与后台审计，同一请求编号安全重试；国内与国际版SUPER_ADMIN可用 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/members/:id/verification` | 超级管理员人工确认联系方式 | admin: SUPER_ADMIN | path:id；id=会员UUID；{channel:mobile\|email,verified:boolean,expectedUpdatedAt}；只调整已有联系方式的验证状态，不修改号码或邮箱 | 返回脱敏联系方式与手机/邮箱独立验证状态；并发变化409；写入专门审计。人工确认后会员需重新登录，临时测试会话不会原地提权 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/health-summary` | 会员健康数量摘要 | admin | path:id；id=会员 UUID | 按指标数量与首末采集时间 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/devices` | 会员设备列表 | admin | path:id；id=会员 UUID | 返回指定会员最多500台设备，含稳定脱敏标识、蓝牙名称、型号、MAC、固件、最近连接和绑定状态 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/sync-diagnostics` | 会员首次连接与同步摘要 | admin: SUPER_ADMIN, APP_OPERATIONS | path:id；超级管理员或App运营角色；会员UUID；只读并审计 | {reports:[{receivedAt,report}],maximumReports:5,firstConnectionOnly:true,collection:{connectionId,startedAt}\|null}；显示系统/App版本、连接、戒指读取/本机保存和上传状态，旧历史保留；空数据或等待不伪报成功/失败 | 核心服务 |
| `GET /api/saydian-app/admin/v1/members/:id/health-records` | 授权查看原始健康记录 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:id，query:limit?，query:reason?；id=会员 UUID；reason=5–300字业务原因，国际SUPER_ADMIN可不填（以服务端会话角色为准），HEALTH_AUDITOR和国内接口仍必填；limit 默认100 最大500 | HealthRecord[]；原因、操作者和请求编号进入专门读取审计；国际免填记录SUPER_ADMIN_EXEMPTION，不跳过审计 | 核心服务 |
| `GET /api/saydian-app/admin/v1/care` | 后台关爱关系 | admin | 无请求体 | 最多500条，双方昵称和指标权限；尚无分页 | 核心服务 |
| `GET /api/saydian-app/admin/v1/devices` | 后台设备快照 | admin | 无请求体 | 最多500条；含会员编号、昵称、蓝牙名称、型号、稳定脱敏设备标识和客户端确认的 MAC；尚无分页 | 核心服务 |
| `GET /api/saydian-app/admin/v1/devices/:id/connections` | 设备连接详情 | admin | path:id；id=设备绑定 UUID | 当前设备快照与最新200条成功连接上报；设备标识由会员范围的单向哈希生成；每条新记录含以 ` \| ` 分隔的完整请求体字符串，不含请求头或登录令牌；历史从本功能上线后开始 | 核心服务 |
| `GET /api/saydian-app/admin/v1/devices/:id/measurements` | 授权查看指定设备的测量记录 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:id，query:reason?，query:page?，query:pageSize?；page默认1；pageSize默认50最大100；HEALTH_AUDITOR需提供5至300字业务原因，SUPER_ADMIN可免填 | 返回该设备绑定或会员范围设备指纹关联的健康记录，含测量值和实际上报的设备标识、型号、类型及来源，并返回total/page/pageSize；每页读取均审计操作者、原因和记录数；哈希设备标识不还原MAC | 核心服务 |
| `GET /api/saydian-app/admin/v1/feedback` | 反馈工单 | admin | query:status?；status=OPEN/IN_PROGRESS/RESOLVED/CLOSED，可选 | 最多500条；含会员编号、昵称、问题内容、处理状态以及已发送给会员的客服回复 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/feedback/:id` | 更新反馈状态并回复会员 | admin: SUPER_ADMIN, APP_OPERATIONS, CUSTOMER_SERVICE | path:id；{status,assignedTo?,replyContent?:2–2000字}；新回复原子保存处理人、时间、会员站内通知和推送任务；相同回复不重复发送 | 反馈记录；会员可在 App 通知中心或客服中心读取自己的回复；系统推送不含回复正文并尊重事务通知设置 | 核心服务 |
| `GET /api/saydian-app/admin/v1/articles` | 后台文章含草稿 | admin | 无请求体 | 最多500条，含分类 | 核心服务 |
| `GET /api/saydian-app/admin/v1/article-categories` | 后台文章分类 | admin | 无请求体 | 分类数组；国际版含固定数字字符串categoryNo（如12），id/parentId仍为UUID，编号不随排序变化 | 核心服务 |
| `POST /api/saydian-app/admin/v1/article-categories` | 新增分类 | admin: SUPER_ADMIN, CONTENT_EDITOR | {name,parentId?,locale?,sort?,enabled?}；parentId 使用分类 UUID；locale可选：en/zh-Hans/zh-Hant/de/fr/es/ja/ko；兼容zh-CN等地区别名；新增缺省zh-Hans，编辑缺省保留原语言；关联分类须同语言；有不同语言文章或子分类时禁止修改分类语言 | 分类记录；国际版含只读categoryNo，数据库自动分配，不接收客户端自选号 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/article-categories/:id` | 编辑分类 | admin: SUPER_ADMIN, CONTENT_EDITOR | path:id；{name,parentId?,locale?,sort?,enabled?}；parentId 使用分类 UUID；locale可选：en/zh-Hans/zh-Hant/de/fr/es/ja/ko；兼容zh-CN等地区别名；新增缺省zh-Hans，编辑缺省保留原语言；关联分类须同语言；有不同语言文章或子分类时禁止修改分类语言 | 分类记录；当前为完整字段保存；国际版categoryNo保持不变，URL id与关联parentId仍为UUID | 核心服务 |
| `POST /api/saydian-app/admin/v1/articles` | 新增文章 | admin: SUPER_ADMIN, CONTENT_EDITOR | {title,contentHtml,summary?,coverUrl?,categoryId?,locale?,status?:DRAFT/PUBLISHED/ARCHIVED,publishedAt?}；categoryId 为 UUID；locale可选：en/zh-Hans/zh-Hant/de/fr/es/ja/ko；兼容zh-CN等地区别名；新增缺省zh-Hans，编辑缺省保留原语言；关联分类须同语言 | Article | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/articles/:id` | 编辑文章 | admin: SUPER_ADMIN, CONTENT_EDITOR | path:id；{title,contentHtml,summary?,coverUrl?,categoryId?,locale?,status?:DRAFT/PUBLISHED/ARCHIVED,publishedAt?}；categoryId 为 UUID；locale可选：en/zh-Hans/zh-Hant/de/fr/es/ja/ko；兼容zh-CN等地区别名；新增缺省zh-Hans，编辑缺省保留原语言；关联分类须同语言 | Article；当前为完整字段保存 | 核心服务 |
| `GET /api/saydian-app/admin/v1/integrations` | 集成登记状态 | admin | 无请求体 | 公开配置、是否已安全保存密钥、登记状态和检查时间；密钥永不回显，登记不等同实时连通 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/integrations/:key` | 维护集成登记和密钥 | admin: SUPER_ADMIN, INTEGRATION_ADMIN | path:key；{state:UNCONFIGURED/CONFIGURED/DISABLED/ERROR,publicConfig?,secrets?:对象,clearSecrets?:boolean}；secrets使用主机外置主密钥加密且只写不回显。wechat_pay另支持仅{miniPaymentAppId:与小程序登录一致的AppID}，拒绝组合参数和替换已有不同AppID | 普通保存返回公开配置和hasSecret；补填返回key和miniPaymentAppIdSaved，保留全部商户密钥、服务器凭证回退、H5配置和状态，CAS防并发覆盖；任何路径不返回密钥内容 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/integrations/wechat_pay/mini-app-id` | 保留H5支付资料补填小程序AppID | admin: SUPER_ADMIN, INTEGRATION_ADMIN | 仅{miniPaymentAppId:小程序AppID}，须与登录AppID一致；原微信支付须已配置；拒绝组合修改和覆盖已有不同AppID | 返回key和miniPaymentAppIdSaved；保留商户密钥、环境回退、H5参数和状态，CAS防并发覆盖；不回显凭证、不启用小程序支付、不调用供应商 | 集成管理员权限；独立路径避免旧版本通用保存误处理 |
| `GET /api/saydian-app/admin/v1/audit-logs` | 审计记录 | admin: SUPER_ADMIN, HEALTH_AUDITOR, READ_ONLY | query:page?；page 默认1，每页100 | AuditLog[] | 核心服务 |
| `GET /api/saydian-app/admin/v1/warnings` | 后台预警摘要 | admin | query:page?；page 默认1，每页100 | 摘要数组，不含健康值 | 核心服务 |
| `GET /api/saydian-app/admin/v1/notifications` | 后台通知 | admin | query:page?；page 默认1，每页100 | 通知列表；非主动群发接口 | 核心服务 |
| `GET /api/saydian-app/admin/v1/legal-documents` | 协议版本列表 | admin | 无请求体 | LegalDocument[] | 核心服务 |
| `POST /api/saydian-app/admin/v1/legal-documents` | 新增协议版本 | admin: SUPER_ADMIN, CONTENT_EDITOR | {documentType,version,title,contentHtml,active,publishedAt?}；同类型仅一个激活版本 | LegalDocument | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/legal-documents/:id` | 编辑协议版本 | admin: SUPER_ADMIN, CONTENT_EDITOR | path:id；{documentType,version,title,contentHtml,active,publishedAt?}；同类型仅一个激活版本 | LegalDocument | 核心服务 |
| `GET /api/saydian-app/admin/v1/admin-users` | 后台账号列表 | admin: SUPER_ADMIN | 无请求体 | 账号、角色、状态，不返回密码散列 | 核心服务 |
| `POST /api/saydian-app/admin/v1/admin-users` | 新建后台账号 | admin: SUPER_ADMIN | {username:3–50位字母数字_.-,displayName:1–50字,password:至少12字符,roles?,role?,active?}；角色见调用手册；至少一角色，默认只读 | 无密码账号信息；400 返回字段校验 errorKey，409 admin_username_exists 表示账号重复 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/admin-users/:id` | 编辑后台账号 | admin: SUPER_ADMIN | path:id；{displayName?,role?,active?}；当前不支持修改密码 | 无密码账号信息 | 核心服务 |
| `GET /api/saydian-app/admin/v1/account-deletions` | 注销任务列表 | admin: SUPER_ADMIN, CUSTOMER_SERVICE | 无请求体 | 注销任务及遮蔽会员资料；非手动执行删除接口 | 核心服务 |
| `POST /api/saydian-app/admin/v1/account-deletions/:id/cancel` | 会员确认后撤销尚未执行的注销 | admin: SUPER_ADMIN | path:id；id=注销任务UUID；{expectedUserId,expectedRequestedAt,confirm:true,reason:5至200字}；仅超级管理员 | CANCELLED任务与ACTIVE账号；原资料保留，旧会话保持撤销；已处理或状态变化返回409 | PostgreSQL行锁、原子审计 |
| `GET /api/saydian-app/admin/v1/settings` | 客服、更新与独立 App 显示设置 | admin | 无请求体 | 按当前部署返回客服/更新设置，含独立say_ring_app_display/cn_app_display显示开关 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/settings/:key` | 保存客服、更新或独立 App 显示设置 | admin: SUPER_ADMIN, APP_OPERATIONS | path:key；{value:非空JSON对象,public?:boolean}；更新通过DownloadManifest校验；cn_app_display支持hideAi/sleepAiEnabled/cardiovascularEnabled/cardiovascularAiEnabled严格布尔，旧表单遗漏的专属布尔保留；say_ring_app_display另允许sleepAiEnabled；say_ring_ios_health_display使用schemaVersion:1/五项metrics；独立say_ring_ios_module_display使用schemaVersion:1/modules:{health_library,mall}；另有say_ring_u19_health版本1/readMetrics与manualMetrics仅血压心率血氧，手动须为读取子集；独立项均须expectedUpdatedAt=当前ISO或首次null、严格布尔且必须公开 | 设置对象；独立key锁/版本冲突409/事务操作者及前后快照审计/各自rollback；不改变AI、指标、测量、上传、购买/支付或其他App | 核心服务 |
| `POST /api/saydian-app/admin/v1/settings/say_ring_ios_health_display/rollback` | 恢复上次Say Ring iOS只读指标配置 | admin: SUPER_ADMIN, APP_OPERATIONS | {expectedUpdatedAt:当前设置updatedAt}；仅SUPER_ADMIN/APP_OPERATIONS；固定设置项say_ring_ios_health_display | 恢复上次保存前五项布尔并返回设置对象；版本冲突409，无历史404；事务内保留操作者和前后快照；不改变AI/上传/其他产品 | 现有AppSetting/AuditLog，无迁移；与保存共用数据库锁 |
| `POST /api/saydian-app/admin/v1/settings/say_ring_ios_module_display/rollback` | 恢复上次Say Ring iOS百科和商城显示 | admin: SUPER_ADMIN, APP_OPERATIONS | {expectedUpdatedAt:当前设置updatedAt}；仅SUPER_ADMIN/APP_OPERATIONS；独立say_ring_ios_module_display | 恢复上次保存前{schemaVersion:1,modules:{health_library,mall}}；冲突409，无历史404；事务审计；不改变五项指标、手动测量、AI、购买/支付或其他产品 | 既有AppSetting/AuditLog，无迁移，与保存共用独立key锁 |
| `POST /api/saydian-app/admin/v1/settings/cn_health_display/rollback` | 恢复赛电健康上次只读指标配置 | admin: SUPER_ADMIN, APP_OPERATIONS | {expectedUpdatedAt}；仅SUPER_ADMIN/APP_OPERATIONS；独立cn_health_display | 恢复五项布尔；版本冲突409，无历史404；原子审计；不修改Ring/上传/测量 | 既有AppSetting/AuditLog，无迁移 |
| `POST /api/saydian-app/admin/v1/settings/cn_module_display/rollback` | 恢复赛电健康上次百科商城配置 | admin: SUPER_ADMIN, APP_OPERATIONS | {expectedUpdatedAt}；仅SUPER_ADMIN/APP_OPERATIONS；独立cn_module_display | 恢复{schemaVersion:1,modules:{health_library,mall}}；版本冲突409，无历史404；不更改其他App | 既有AppSetting/AuditLog，无迁移 |
| `GET /api/saydian-app/admin/v1/commerce-products` | 总后台商品列表 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, CUSTOMER_SERVICE, READ_ONLY | query:search?，query:page?，query:status?，query:pageSize?，query:categoryId?；search可查商品名或ERP编号；status可选；page默认1；pageSize默认10/最大100；categoryId可选UUID或uncategorized（上级含后代） | {items,total,page,pageSize,categories}；筛选后按商品计数和分页，包含全部规格；categories为商城分类及层级label；不直接改权威库存 | 主库商城/聚水潭 |
| `POST /api/saydian-app/admin/v1/commerce-products` | 拒绝手工新增ERP商品 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | 请先通过聚水潭商品同步建立商品和SKU | HTTP 400；不会创建第二套库存 | 聚水潭 |
| `POST /api/saydian-app/admin/v1/commerce-products/erp-import` | 按SKU定位SPU并实时导入ERP商品 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {sku:单个ERP SKU，最多100字符}；先定位款式编码，再查询同款全部SKU及库存 | 商品及库存接口调用成功后导入全部同款规格；库存完整查询中未返回记录的SKU库存记0，erpLookup.zeroStockSkuIds列出这些编码，未伪造原始库存响应；已返回数量按原规则保存。未配置、无权限、商品未找到、接口错误、无效库存响应或分页不完整均不导入；503返回errorKey=jushuitan_unavailable及受控中文诊断，不回显供应商原文或密钥，并记录集成最近错误 | 聚水潭商品查询与库存查询 |
| `POST /api/saydian-app/admin/v1/commerce-products/batch` | 商品批量上下架与归档 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {ids:商品UUID数组,action:PUBLISH/DISABLE/ARCHIVE}；ERP和自建商品保留各自库存权威 | 批量处理结果 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/admin/v1/commerce-products/:id/erp-assignment` | 核对并校正ERP规格归属 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；path:id；{action:preview\|apply,fingerprint?:预览摘要}；最多100规格 | 按精确SKU实时核对ERP款式；预览无业务写入，确认时重查ERP并CAS校验版本，仅修改规格productId/erpItemId；新款式为草稿，保留SKU、库存、价格、合作价与订单快照 | 超级管理员/商城运营；事务、行锁、审计；无SQL迁移 |
| `POST /api/saydian-app/admin/v1/commerce-products/inventory-sync` | 实时同步聚水潭库存 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | 无参数；同步未归档ERP商品的启用SKU，最多5000个 | 返回productCount、skuCount、updatedSkuCount及syncedSkuCount、skippedSkuCount、skippedSkuIds；成功且完整查询中未返回的SKU跳过并保留库存及旧订单扣库存记录，其余返回库存正常同步；全部未返回时不写业务数据。只扣除尚未同步ERP的已付款本站订单；未付款不占库存；仅对成功返回的SKU记录旧订单库存释放，付款再扣、取消不重复返还；允许已付款超卖并保留负库存缺货数，只更新库存；无效数量、接口失败或分页不完整仍中止，已同步范围的订单或SKU并发变化时事务回滚；400/409分别返回SKU校验、并发冲突的受控中文诊断及inventory_sync_* errorKey；500返回inventory_sync_internal，可含结构化Prisma错误码，不回显内部错误原文；503返回errorKey=jushuitan_unavailable及受控中文诊断，不回显供应商原文或密钥，并记录集成最近错误 | 聚水潭库存查询；本地SKU库存与订单占用；管理员审计 |
| `PATCH /api/saydian-app/admin/v1/commerce-products/:id/skus` | 快速修改商品SKU售价与库存 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=商品UUID；{skus:[{id:SKU UUID,updatedAt:当前更新时间,salePriceCents:整数分,stock:非负整数，或原样保留当前超卖负数,image?,enabled?:boolean}]}；每次1至100条 | 原子更新并返回商品；版本过期409且不部分保存；ERP商品后续同步可能覆盖售价/库存/图片；本地禁用不会被ERP同步重新开启；ERP禁用仍会关闭SKU | 主库商城/聚水潭 |
| `PATCH /api/saydian-app/admin/v1/commerce-products/:id` | 编辑商品展示资料 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=商品UUID；{displayName?,subtitle?,brand?,categoryId?,coverImage?,gallery?,detailHtml?,tags?,status?,featured?,sort?,localArchived?,skuDetails?:[{id,updatedAt,specification?,image?,enabled?:boolean}]}；ERP规格资料最多100条，仅提交变更字段；兼容旧skuImages图片请求，二者不能同时提交 | 原子保存展示资料及ERP规格名称/图片/启用状态；SKU归属与更新时间须匹配，冲突409整单回滚；不修改ERP编码、SKU绑定、售价和库存；后续ERP商品资料同步可能覆盖手工规格名称；SKU本地禁用不会被ERP同步重新开启；ERP禁用仍会关闭SKU | 主库商城/聚水潭 |
| `DELETE /api/saydian-app/admin/v1/commerce-products/:id` | 永久删除未产生业务历史的商品 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=商品UUID；删除前需由后台二次确认 | 无订单或评价时清理购物车、收藏及商品SKU后返回{deleted:true}；已有订单或评价返回409并要求归档 | 主库商城 |
| `GET /api/saydian-app/admin/v1/commerce-categories` | 商城分类 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, CUSTOMER_SERVICE, READ_ONLY | 无请求体 | 分类树平铺数据 | 核心服务 |
| `POST /api/saydian-app/admin/v1/commerce-categories` | 新增商城分类 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {name,parentId?,iconUrl?,sort?,enabled?} | 分类 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-categories/:id` | 编辑商城分类 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=分类UUID；字段同新增 | 分类 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-banners` | 商城首页轮播 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, READ_ONLY | 无请求体 | 按排序返回的轮播图 | 核心服务 |
| `POST /api/saydian-app/admin/v1/commerce-banners` | 新增商城轮播 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {title,imageUrl,targetUrl?,sort?,enabled?} | 轮播图 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-banners/:id` | 编辑商城轮播 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=轮播UUID；字段同新增 | 轮播图 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-business-configs` | 商城业务设置 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, READ_ONLY | 无请求体 | 运费、客服等非密钥商城配置 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-business-configs/:key` | 保存商城业务设置 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:key；key=配置键；{label?,value?,enabled?} | 商城配置；支付、ERP等密钥仍由集成中心管理 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-reviews` | 商城评价管理 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, CUSTOMER_SERVICE, READ_ONLY | 无请求体 | 真实订单评价、脱敏会员和商品摘要 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-reviews/:id` | 设置评价展示状态 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, CUSTOMER_SERVICE | path:id；id=评价UUID；{published:boolean} | 评价；不能改写评分或正文 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-orders` | 总后台订单 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, CUSTOMER_SERVICE, READ_ONLY | query:status?，query:page?，query:search?，query:kind?；status可选；page默认1 | 订单、商品、支付、物流、售后、完整地址和推广上级；仅SUPER_ADMIN返回收货原手机号，其他角色脱敏 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-orders/:id` | 维护订单备注 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=订单UUID；{adminRemark?}；订单状态不能手工改写 | 订单 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-orders/:id/erp` | 读取订单ERP状态、包裹与操作日志缓存 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, CUSTOMER_SERVICE, READ_ONLY | path:id；id为订单UUID | {erpStatus,orderStatus,shipments,items,state,syncedAt,truncated}；最多最近300日志；GET不调供应商、不排队 | 订单查看权限；无关联或未配置明确返回；不返回供应商原始响应 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:id/erp-sync` | 获取当前订单ERP状态、包裹与操作日志 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id为订单UUID；空对象 | 同一订单每分钟幂等排队；轮询GET获取结果 | SUPER_ADMIN/COMMERCE_OPERATIONS；审计；不更改付款/退款或供应商订单 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:id/manual-payment` | 待付款订单调价或登记线下收款 | admin: SUPER_ADMIN | path:id；id=订单UUID；仅SUPER_ADMIN；{action:ADJUST_PRICE\|CONFIRM_OFFLINE_PAID,payableCents:正整数分,note:2–500字,orderVersion,idempotencyKey:8–120字符} | 更新后的订单、商品金额分摊和收款记录；确认线下收款成功后扣库存，历史已扣库存不重复扣；重复同键同参数返回reused=true；异参、过期版本、非新系统订单、非待付款或渠道支付处理中均拒绝 | 主库商城；线下收款只登记已核实结果，不调用或伪造第三方支付 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:id/close` | 关闭未付款订单 | admin: SUPER_ADMIN | path:id；id=订单UUID；仅SUPER_ADMIN；{note:2–500字,orderVersion,idempotencyKey:8–120字符} | CANCELLED订单；退回占用优惠券与积分，新订单未付款不扣库存，旧订单仅返还尚未释放的原扣减；在线支付未关单时拒绝 | 主库商城 |
| `GET /api/saydian-app/admin/v1/commerce-orders/:id/fulfillment-preview` | 本地订单可发货数量 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；订单UUID路径参数；限超级管理员/商城运营 | {orderId,version,status,items:[{orderItemId,name,quantity,shippedQuantity,refundedQuantity,afterSaleReservedQuantity,remainingQuantity}],shipments,unavailableReason?}；旧包裹或售后归属不明时阻断 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:id/shipments` | 登记本地商品分包发货 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；{version,logisticsCompany,trackingNo,items:[{orderItemId,quantity}]}；仅已接管的新LOCAL已付款订单；运单号3–100位字母数字._- | 发货预览结构及shipmentId/replayed；同订单同运单同内容重试幂等，异参/超量/过期版本409；不生成承运轨迹 | 主库商城；支付操作还依赖已验收的支付渠道配置 |
| `GET /api/saydian-app/admin/v1/commerce-orders/:id/shipping-refunds/preview` | 核验独立退运费额度 | admin: SUPER_ADMIN, FINANCE | path:id；已支付订单ID；仅财务或超级管理员 | 返回剩余运费、剩余现金、maximumCents与orderVersion；未知历史或进行中申请阻断 | 核心服务 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:id/shipping-refunds` | 申请独立退运费 | admin: SUPER_ADMIN, FINANCE | path:id；amountCents、reason、requestKey、orderVersion；仅财务或超级管理员 | 创建待审核SHIPPING_ONLY售后；审核后退款，不返积分、不冲商品佣金 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-after-sales` | 总后台售后 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, CUSTOMER_SERVICE, READ_ONLY | query:status?；status可选 | 售后、退款及订单摘要 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-after-sales/:id` | 审核售后 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, CUSTOMER_SERVICE, FINANCE | path:id；id=售后UUID；{status,returnLogisticsCompany?,returnTrackingNo?} | 售后；退款成功状态只能由真实回调完成 | 支付/聚水潭 |
| `GET /api/saydian-app/admin/v1/commerce-coupons` | 优惠券 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, CUSTOMER_SERVICE, READ_ONLY | 无请求体 | 优惠券及领取数量 | 核心服务 |
| `POST /api/saydian-app/admin/v1/commerce-coupons` | 新增优惠券 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {name,value,minimumSpendCents,totalQuantity?,validFrom,validUntil,status?,employeeDistributable?,perEmployeeLimit?} | 优惠券；金额单位分 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-coupons/:id` | 编辑优惠券 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id=优惠券UUID；字段同新增 | 优惠券 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-employees` | 员工推广 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, READ_ONLY | 无请求体 | 推广员工和钱包摘要；手机号遮蔽 | 核心服务 |
| `GET /api/saydian-app/admin/v1/commerce-commissions` | 奖金明细 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, FINANCE, READ_ONLY | 无请求体 | 奖金规则、计提和历史只读流水 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/commerce-commissions/plan` | 保存佣金及提现规则 | admin: SUPER_ADMIN, FINANCE | {enabled,rateBps,settlementDays,withdrawalEnabled,minimumWithdrawCents,dailyWithdrawLimitCents,reviewRequired:true}；新规则不追改已计提快照 | 佣金计划与提现规则 | 财务人工审批 |
| `GET /api/saydian-app/admin/v1/commerce-jobs` | 商城集成任务 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, INTEGRATION_ADMIN, READ_ONLY | query:status?；status可选 | 聚水潭等任务状态；未配置不伪报成功 | 核心服务 |
| `POST /api/saydian-app/admin/v1/commerce-jobs/:id/retry` | 重试商城集成任务 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, INTEGRATION_ADMIN | path:id；id=失败或死信任务UUID | 重新排队任务 | 聚水潭 |
| `POST /api/saydian-app/admin/v1/commerce-jobs/product-sync` | 安排聚水潭商品同步 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, INTEGRATION_ADMIN | {modifiedBegin?,modifiedEnd?}；缺省最近24小时，最长31天 | 幂等同步任务；任务成功才更新ERP商品与库存快照 | 聚水潭 |
| `POST /api/saydian-app/admin/v1/commerce-jobs/fulfillment-sync` | 安排聚水潭物流同步 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS, INTEGRATION_ADMIN | 无请求体；同一小时幂等 | 物流同步任务；任务成功才更新发货状态 | 聚水潭 |
| `GET /api/saydian-app/admin/v1/payments` | 统一支付流水 | admin: SUPER_ADMIN, FINANCE, COMMERCE_OPERATIONS, READ_ONLY | query:status?，query:page?；status可选；page默认1 | 商城订单、健康报告和健康会员支付单 | 核心服务 |
| `GET /api/saydian-app/admin/v1/health-reports` | 健康报告任务 | admin: SUPER_ADMIN, HEALTH_AUDITOR, CUSTOMER_SERVICE, READ_ONLY | query:status?，query:reportType?；status可选 | 报告任务、数据范围、生成版本和失败原因；不直接返回敏感原始数据 | 核心服务 |
| `POST /api/saydian-app/admin/v1/health-reports/:id/retry` | 重试失败健康报告 | admin: SUPER_ADMIN, HEALTH_AUDITOR | path:id；id=失败报告UUID | 重新排队且不重复扣次数 | AI供应商 |
| `GET /api/saydian-app/admin/v1/health-report-offers` | 健康报告价格方案 | admin | 无请求体 | 全部历史版本及启用状态 | 核心服务 |
| `POST /api/saydian-app/admin/v1/health-report-offers` | 新增健康报告价格版本 | admin: SUPER_ADMIN, FINANCE | {offerKey,title,description,entitlement,priceCents,creditCount,durationDays?,platforms,appleProductId?,active?,effectiveFrom?,effectiveUntil?} | 不可变的新价格版本；金额单位分 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/health-report-offers/:id` | 发布价格方案新版本 | admin: SUPER_ADMIN, FINANCE | path:id；id=旧版本UUID；字段同新增 | 停用旧版本并创建新版本，不原地改写历史价格 | 核心服务 |
| `GET /api/saydian-app/admin/v1/notification-campaigns` | 营销通知任务 | admin | 无请求体 | 草稿、计划、发送结果和失败数 | 核心服务 |
| `POST /api/saydian-app/admin/v1/notification-campaigns` | 创建营销通知草稿 | admin: SUPER_ADMIN, APP_OPERATIONS | {name,type,title,body,deepLink?,audience:{allActive:true\|userIds:[]},scheduledAt?} | 营销通知草稿；不会发送给未同意营销通知的会员 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/notification-campaigns/:id` | 编辑营销通知草稿 | admin: SUPER_ADMIN, APP_OPERATIONS | path:id；id=草稿UUID；字段同新增 | 营销通知草稿 | 核心服务 |
| `POST /api/saydian-app/admin/v1/notification-campaigns/:id/schedule` | 安排营销通知 | admin: SUPER_ADMIN, APP_OPERATIONS | path:id；id=草稿UUID | 计划任务；实际发送由Worker完成并逐用户记录 | 推送供应商 |
| `GET /api/saydian-app/admin/v1/commerce-campaigns` | 查询商城活动及规格额度 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | 无 | 活动列表，含商品规格、活动价、库存和已占用量 | 商城主库 |
| `GET /api/saydian-app/admin/v1/commerce-campaigns/skus` | 搜索活动可选规格 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | query:q?；q：商品名或规格编码 | 在售规格及售价、库存，最多50条 | 商城主库 |
| `GET /api/saydian-app/admin/v1/commerce-campaigns/products` | 按商品浏览活动可选规格 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | query:q?，query:page?；page、q：商品名称、商品编码、规格名称或 SKU 编码 | 每页12件在售商品，含各商品全部已启用规格、售价和库存 | 商城主库 |
| `POST /api/saydian-app/admin/v1/commerce-campaigns` | 创建限时限量购 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | name、startsAt、endsAt、offers；每项含skuId、priceCents、quota、minimum、maximum | 新活动及编号；重叠时段会被拒绝 | 商城主库 |
| `PATCH /api/saydian-app/admin/v1/commerce-campaigns/:id` | 编辑商城活动 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id、版本号version及完整活动配置；兼容旧版待开始活动编辑 | 保留已占用库存和订单成交价；过期版本、库存不足或时段冲突返回409；已停止的活动保持停止 | 商城主库 |
| `POST /api/saydian-app/admin/v1/commerce-campaigns/:id/stop` | 停止商城活动 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；id | 活动编号；新订单恢复常规售价 | 商城主库 |
| `GET /api/saydian-app/admin/v1/commerce-jobs/token-renewal` | 读取聚水潭自动续期状态 | admin: SUPER_ADMIN, INTEGRATION_ADMIN, COMMERCE_OPERATIONS, READ_ONLY | 无请求体 | 仅非敏感有效期、计划、最近结果；不返回令牌 | 后台ERP任务读取角色 |
| `PUT /api/saydian-app/admin/v1/commerce-jobs/token-renewal` | 配置聚水潭自动续期 | admin: SUPER_ADMIN, INTEGRATION_ADMIN | {enabled,accessToken?,refreshToken?,issuedAt?,expiresAt?}；首次启用或重新授权须同次令牌及有效期 | 非敏感计划；令牌加密存储、不回显；续期中禁止覆盖 | 超级管理员或集成管理员；真实续期由遵守维护开关的Worker执行 |
| `GET /api/saydian-app/admin/v1/api-docs` | 接口中心路由与说明 | admin | 无请求体 | 代码生成的方法/路径/鉴权/参数与可编辑业务说明；标记过期项 | 核心服务 |
| `PATCH /api/saydian-app/admin/v1/api-docs/:routeKey` | 编辑接口业务说明 | admin: SUPER_ADMIN, API_DOC_EDITOR | path:routeKey；routeKey=控制器方法键；{title,summary,businessExample?,errorGuidance?,tags?,deprecated?,deprecationNote?}；不能修改方法和路径 | 接口说明草稿 | 代码生成路由目录 |
| `GET /api/saydian-app/admin/v1/api-docs/releases/list` | 接口文档版本 | admin | 无请求体 | 最近100个草稿、审核、已发布和归档版本 | 核心服务 |
| `POST /api/saydian-app/admin/v1/api-docs/releases` | 创建接口文档发布草稿 | admin: SUPER_ADMIN, API_DOC_EDITOR | {changeNote}；存在过期说明时拒绝 | 冻结的脱敏文档快照 | 核心服务 |
| `POST /api/saydian-app/admin/v1/api-docs/releases/:id/submit` | 提交接口文档审核 | admin: SUPER_ADMIN, API_DOC_EDITOR | path:id；id=文档版本UUID | IN_REVIEW版本 | 核心服务 |
| `POST /api/saydian-app/admin/v1/api-docs/releases/:id/publish` | 发布接口文档 | admin: SUPER_ADMIN | path:id；id=审核中文档版本UUID | PUBLISHED版本；仅超级管理员 | 核心服务 |
| `POST /api/saydian-app/admin/v1/api-docs/releases/:id/rollback` | 恢复历史接口文档 | admin: SUPER_ADMIN | path:id；id=历史版本UUID；{changeNote?} | 新的已发布版本；路由签名不同时拒绝 | 核心服务 |
| `GET /api/saydian-app/admin/v1/api-docs/export/file` | 导出脱敏接口文档 | admin | query:format?；format=markdown/openapi | Markdown文本或OpenAPI 3.1对象；Token、手机号和IP示例脱敏 | 核心服务 |
| `POST /api/saydian-app/admin/v1/provider-events/replay` | 回放已验签支付回调 | admin: SUPER_ADMIN, FINANCE | {limit?:1–100}；先解除回调处理暂停；只回放已持久化且verifiedAt不空的事件 | {items:[{id,processed,error?}],remaining}；失败不算完成 | 支付回调Inbox |
| `POST /api/saydian-app/admin/v1/commerce-after-sales/:id/refund` | 按已审核售后发起退款 | admin: SUPER_ADMIN, FINANCE | path:id；id=售后UUID；{reason?}；退款金额由售后单确定 | 退款记录；渠道受理不等于成功，最终以验签回调或已验签同步结果为准 | 微信支付/支付宝 |
| `POST /api/saydian-app/admin/v1/payments/:id/refunds` | 财务发起指定支付退款 | admin: SUPER_ADMIN, FINANCE | path:id；id=支付UUID；{amountCents,reason,afterSaleId?,idempotencyKey}；金额单位分 | 幂等退款记录；Apple购买退款需由App Store处理 | 微信支付/支付宝 |
| `POST /api/saydian-app/admin/v1/commerce-orders/:orderId/payments/:paymentId/close` | 关闭待付款订单的在线支付 | admin: SUPER_ADMIN | path:orderId，path:paymentId；orderId=订单UUID；paymentId=支付UUID；仅SUPER_ADMIN；{note:2–500字,orderVersion,idempotencyKey:8–120字符} | 渠道确认关单后返回CLOSED和新订单版本；渠道未确认时不改变本地支付状态 | 微信支付关单/支付宝trade.close |
| `GET /api/saydian-app/admin/v1/commerce-after-sales/:saleId/evidence/:fileId` | 后台授权查看售后证据图片 | admin | path:saleId，path:fileId；saleId=售后UUID，fileId=该售后实际关联的文件UUID；后台Bearer和commerce-after-sales/read权限 | HTTP200原始JPEG/PNG/WebP二进制，不含data或公开URL；校验订单会员文件归属并成功写COMMERCE_EVIDENCE_READ审计后返回；权限403、未关联404、存储503；审计失败不返回图片 | 私有object_storage与强制读取审计；角色沿用后台售后读取权限 |
| `GET /api/saydian-app/admin/v1/commerce/withdrawals` | 提现审核分页列表 | admin: SUPER_ADMIN, FINANCE | query:*；page/pageSize/status | {items,total,page,pageSize}；收款标识脱敏 | 主库资金账本 |
| `POST /api/saydian-app/admin/v1/commerce/withdrawals/:id/review` | 审批提现申请 | admin: SUPER_ADMIN, FINANCE | path:id；{version,idempotencyKey,decision:APPROVE/REJECT,note}；拒绝同事务释放冻结 | 提现记录；重复同键幂等，异参或旧版本409 | 主库资金账本 |
| `POST /api/saydian-app/admin/v1/commerce/withdrawals/:id/manual-receipt` | 登记真实人工转账回执 | admin: SUPER_ADMIN, FINANCE | path:id；{version,idempotencyKey,providerTransferId,amountCents,recipientOpenId,receiptReference,evidence,completedAt,confirmedExternalResult:true}；核验金额及收款身份 | 提现记录；仅登记已完成的真实转账，不发起任何第三方付款 | 财务人工核验凭证 |
| `POST /api/saydian-app/admin/v1/commerce/withdrawals/:id/verify-original-transfer` | 核验迁入在途原转账结果 | admin: SUPER_ADMIN, FINANCE | path:id；回执字段同manual-receipt，另result=SUCCEEDED/FAILED；必须原转账号一致、已接管且PROCESSING/WAIT_USER_CONFIRM | 成功结账或失败释放冻结；不得创建新转账单 | 原渠道回执 |
| `GET /api/saydian-app/admin/v1/commerce-gift-erp` | 查看聚水潭售后兑换卡联动状态 | admin: SUPER_ADMIN | 无；仅超级管理员 | 私有监听配置、更新时间、已核实关联本平台兑换卡的待核对数、最近检查及脱敏错误；无密钥 | 主库礼品兑换；默认关闭，保持维护状态 |
| `PUT /api/saydian-app/admin/v1/commerce-gift-erp` | 配置聚水潭售后兑换卡联动 | admin: SUPER_ADMIN | {enabled:boolean,allShops?:boolean(默认false；true覆盖全部线上/线下及新增店铺),shopIds:正整数数组最多20(全部模式可空),startAt:ISO时间,expectedUpdatedAt:ISO或首次null}；仅中国站超级管理员 | 最新配置状态；申请冻结，good_status=SELLER_RECEIVED即作废，不等待平台退款；尚未收货的撤销/驳回解除本单冻结；并发修改409；开始后起始时间和已有店铺不可移除；可扩大为全部店铺但不能缩小全部范围；暂停不自动解冻 | 主库礼品兑换；固定只读聚水潭接口，明文密钥不返回 |
| `GET /api/saydian-app/admin/v1/commerce-gift-erp/logs` | 查看售后冻结和作废日志 | admin: SUPER_ADMIN | query:*；page；仅超级管理员 | 分页20条；仅展示已核实关联本平台兑换卡的冻结/解除/作废及待核对记录，另含配置日志；普通商品和未核实关联记录不计入列表/总数；动作、卡号、ERP售后及订单标识、前后状态、核对原因，不含ERP原始客户信息 | 主库AuditLog；no-store |
| `GET /api/saydian-app/admin/v1/commerce-gift-erp/void-records` | 查询兑换卡作废记录 | admin: SUPER_ADMIN | query:*；q可查询卡号/订单号/ERP内部订单号/售后单号，最多80字；source=MANUAL/ERP可选；page；仅超级管理员 | 只读分页20条，统一既有手动作废与售后确认收货自动作废审计：卡号、作废时间、来源、原因、操作人、关联订单及售后单、前后状态；无删除或回写 | 主库AuditLog；no-store；保留历史，不补造业务记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-query-accounts` | 查询账号及累计统计 | admin: SUPER_ADMIN | 仅总管理员 | 账号公开字段、version、累计查询/无效请求/卡数/已兑换数、最近查询时间；不含密码Hash | 最多100账号；不分页；同卡多次查询分别计数 |
| `POST /api/saydian-app/admin/v1/commerce-gift-query-accounts` | 创建独立查询账号 | admin: SUPER_ADMIN | {username,displayName,password,active}；账号3至64位字母数字_-；密码至少10字符最多72字节 | 账号公开字段；不返回密码 | 总管理员；bcrypt12；管理员操作审计 |
| `PUT /api/saydian-app/admin/v1/commerce-gift-query-accounts/:id` | 编辑、停用或重设查询账号密码 | admin: SUPER_ADMIN | path:id；path:id；{displayName,active,version,password?}；密码留空保留 | 账号公开字段及递增version | 总管理员；并发版本检查；撤销该账号所有旧会话；保留历史日志 |
| `GET /api/saydian-app/admin/v1/commerce-gift-query-logs` | 查询账号查卡日志 | admin: SUPER_ADMIN | query:*；accountId可选UUID、page从1起 | {items,total,page}；每页30；含账号、时间、结果计数和卡号/状态/订单快照 | 仅总管理员；最新在前；不返回会话Token、密码、IP或会员资料 |
| `GET /api/saydian-app/admin/v1/commerce-gift-batches` | 查询礼品卡生成批次 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | query:*；q/page | 分页元数据；不补导明文 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-cards` | 查询礼品卡 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | query:*；q/page/batchId/status | 编号、卡号、当前商品、允许规格、状态及关联订单；无哈希 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-redemptions` | 查询礼品兑换记录 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | query:*；q/page | 会员ID、验证手机号及时间、兑换时间、可信IP、订单号和商品地址快照 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-products` | 查询可配置的礼品商品 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | 无 | 已上架商品和启用规格，最多1000款 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-settings` | 查看礼品兑换开放状态 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | 无 | {enabled} | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/commerce-gift-cards/:id/qr` | 查看礼品卡二维码 | admin: SUPER_ADMIN | path:id；id为兑换卡UUID | {serialNo,cardNo,link,qrDataUrl}；二维码不含校验码 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saydian-app/admin/v1/commerce-gift-batches` | 生成礼品卡并首次导出明文 | admin: SUPER_ADMIN | {name,quantity:1至100,productId,allowedSkuIds,expiresAt?,requestKey} | {batchId,batchNo,alreadyGenerated,filename,csv}；明文仅首次响应，重试csv=null；只存bcrypt哈希；新卡未启用 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `POST /api/saydian-app/admin/v1/commerce-gift-cards/actions` | 启用、改绑或作废礼品卡 | admin: SUPER_ADMIN | {action:ACTIVATE/BIND/VOID,ids或batchId或cardNos或兼容numbers,reason,version?,downloadConfirmed?,productId?,allowedSkuIds?,expiresAt?} | {changed}；cardNos为8位且8开头卡号（如80100611），仅开启/换绑，与numbers/ids/batchId互斥；支持粘贴分隔文本或字符串数组，去重后最多100个，缺失或非未启用整批拒绝；numbers保留旧管理编号兼容；仅未启用卡可改绑，跨商品改绑保留原卡号和校验码 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `PUT /api/saydian-app/admin/v1/commerce-gift-settings` | 开放或暂停礼品兑换 | admin: SUPER_ADMIN | {enabled:boolean} | {enabled}；默认关闭，审计记录；不改变原维护状态 | 主库礼品兑换；鉴权、分维度限频和不可变交易记录 |
| `GET /api/saydian-app/admin/v1/partners/:id/customer-images` | 查看伙伴客户资料图片列表 | admin: SUPER_ADMIN | path:id，query:page?；id为伙伴UUID、page?；每页10张 | {items,total,page,pageSize}；仅文件元数据，不返回公开URL或对象存储键 | 总管理员；包括停用伙伴资料；私有文件不进入伙伴端 |
| `POST /api/saydian-app/admin/v1/partners/:id/customer-images` | 上传保存伙伴客户资料图片 | admin: SUPER_ADMIN | path:id，file:file；id为伙伴UUID；multipart file；JPG/PNG/WebP单张不超过10MB；客户端每批最多20张逐张上传 | 保存的文件元数据；内容类型以完整解码结果为准，保留原始图片字节；每伙伴最多200张；记录上传审计 | 总管理员；大小/格式/解码/像素限制，兼容JPEG结束标记后的附加数据；私有对象存储，按伙伴绑定，不改变客户或伙伴账号资料 |
| `GET /api/saydian-app/admin/v1/partners/:id/customer-images/:fileId` | 读取伙伴客户资料私有图片 | admin: SUPER_ADMIN | path:id，path:fileId；id为伙伴UUID、fileId为其资料文件UUID；后台Bearer会话 | 原始图片流；Cache-Control:private,no-store；读取审计；公共文件接口不可读取 | 仅总管理员；严格验证文件属于该伙伴；无公开签名链接 |
| `GET /api/saydian-app/admin/v1/partners` | 总后台品牌伙伴列表 | admin | query:search?，query:page?；search?、page? | 伙伴资料、等级、钱包及会员/订单数量；不返回密码或会话 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partners` | 开通品牌伙伴账户 | admin: SUPER_ADMIN | {username,name,mobile?,password,levelId}；密码10至128字符 | 新伙伴及零余额/零保证金钱包；事务内留审计 | 主库；伙伴身份与会员/员工推广隔离 |
| `PATCH /api/saydian-app/admin/v1/partners/:id` | 编辑或停用品牌伙伴 | admin: SUPER_ADMIN | path:id；{updatedAt,name?,mobile?,levelId?,active?}；CAS防覆盖 | 更新后伙伴；停用立即吊销全部伙伴会话 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partners/:id/reset-password` | 重置品牌伙伴密码 | admin: SUPER_ADMIN | path:id；{password}；密码10至128字符 | {changed:true}；全部旧会话失效，审计不记录密码 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partners/:id/promotion` | 查看品牌伙伴推广素材 | admin | path:id；id为伙伴UUID | H5链接和专属二维码 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partners/members/:id/assignment` | 调整会员品牌伙伴归属 | admin: SUPER_ADMIN | path:id；会员id；{partnerId:UUID\|null,expectedPartnerId:UUID\|null,reason} | {userId,partnerId}；即时更改资料访问归属，历史交易不变；事务内审计 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partner-levels` | 合作等级列表 | admin | 无请求体 | 战略合作/核心合作/优选合作默认等级及新增等级 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partner-levels` | 新增合作价格等级 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | {name,sort?,active?} | 等级记录；不创建上下级分佣关系 | 主库；伙伴身份与会员/员工推广隔离 |
| `PATCH /api/saydian-app/admin/v1/partner-levels/:id` | 编辑合作等级 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:id；{name,sort?,active?,updatedAt} | CAS更新等级；停用等级暂停新采购 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partner-prices` | 查询已导入伙伴商品 | admin | query:levelId，query:search?，query:page?，query:groupBy?，query:pageSize?，query:categoryId?；levelId、search?、page?、groupBy?:product；product模式支持pageSize默认10/最大100及categoryId可选UUID或uncategorized（上级含后代） | 默认SKU分页；groupBy=product按商城商品分页并包含当前等级全部已导入规格，返回独立名称/规格/零售价及原ERP编码；product模式含categories筛选选项，total按筛选后商品计数 | 主库；不实时调用ERP；保留已有合作价 |
| `PATCH /api/saydian-app/admin/v1/partner-prices/:levelId/:skuId` | 编辑伙伴商品及等级合作价 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:levelId，path:skuId；levelId、skuId；{priceCents,enabled?,productName?,specification?,retailPriceCents?,updatedAt:旧时间\|null} | CAS更新展示名称、规格及价格；禁止更换原SKU/ERP绑定；不追改商城或历史订单 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partner-prices/import-options` | 查询商城导入候选规格 | admin | query:levelId，query:search?，query:page?；levelId、search?、page? | 未删除的ERP/本地商城规格，标记当前等级已导入项，每页30条 | 主库；后台伙伴商品读权限 |
| `POST /api/saydian-app/admin/v1/partner-prices/:levelId/import` | 手动导入伙伴商品规格 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:levelId；levelId；{skuIds:不同UUID数组，1至100项} | 快照商城名称、规格和零售价；保留原SKU与ERP编码；新合作价停用；重复导入不覆盖 | 超级管理员/商城运营；事务及审计 |
| `POST /api/saydian-app/admin/v1/partner-prices/:levelId/batch-delete` | 批量移除等级伙伴商品 | admin: SUPER_ADMIN, COMMERCE_OPERATIONS | path:levelId；levelId；{items:[{skuId,updatedAt:旧时间}]}，1至100项 | 全部CAS校验，冲突整批回滚；仅删当前等级配置，商城/其他等级/历史订单保留 | 超级管理员/商城运营；事务及审计 |
| `GET /api/saydian-app/admin/v1/partner-finance/:id/wallet` | 查询品牌伙伴资金账户 | admin | path:id；id为伙伴UUID | 独立消费余额和保证金，整数分 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partner-finance/:id/ledger` | 查询品牌伙伴资金账本 | admin | path:id，query:account?，query:page?；id为伙伴UUID、account?、page? | 不可变资金明细 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/admin/v1/partner-finance/:id/orders` | 查询品牌伙伴采购订单 | admin | path:id，query:page?；id为伙伴UUID、page?；财务只读 | {items,total,page,pageSize}；金额、商品、地址及发货，无支付原始响应 | 主库；含已停用伙伴历史交易 |
| `GET /api/saydian-app/admin/v1/partner-finance/:id/recharges` | 查询品牌伙伴充值记录 | admin | path:id，query:page?；id为伙伴UUID、page? | 充值状态与入账时间 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partner-finance/:id/deposit` | 登记品牌伙伴保证金 | admin: SUPER_ADMIN | path:id；仅SUPER_ADMIN；id为伙伴UUID；{type:DEPOSIT_RECEIPT\|DEPOSIT_RETURN\|DEPOSIT_CORRECTION,deltaCents,reason,referenceNo?,idempotencyKey} | 独立保证金流水；不得透支或增加消费余额；记录操作人、凭证、变动前后余额；幂等审计 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/admin/v1/partner-finance/:id/balance-recharge` | 手动充值品牌伙伴余额 | admin: SUPER_ADMIN | path:id；仅SUPER_ADMIN；id为伙伴UUID；{amountCents,reason,referenceNo?,idempotencyKey} | 正整数分入账；MANUAL_RECHARGE不可变流水及操作人快照/前后余额审计，同一请求只入账一次 | 不生成在线支付凭证；不计入支付渠道外部收款 |
| `GET /api/saydian-app/admin/v1/partner-applications` | 合作申请审核清单 | admin: SUPER_ADMIN | query:status?，query:page?；status?:PENDING/APPROVED/REJECTED、page? | {items,total,page,pageSize} | 仅SUPER_ADMIN |
| `POST /api/saydian-app/admin/v1/partner-applications/:id/review` | 审核合作申请并开通账户 | admin: SUPER_ADMIN | path:id；id为申请UUID；{decision:APPROVED/REJECTED,levelId?,username?,reason?}；未通过原因必填 | 审核结果；通过同事务创建零资金账户、绑定会员并审计 | 仅SUPER_ADMIN；已有账号不按名称自动接管 |
| `POST /api/saydian-app/admin/v1/partners/:id/link-member` | 明确绑定账户所属商城会员 | admin: SUPER_ADMIN | path:id；id为伙伴UUID；{memberId:会员UUID或null} | {linkedMemberId}；旧伙伴会话失效，审计前后绑定 | 仅SUPER_ADMIN；唯一已验证会员；不修改会员推广归属 |
| `GET /api/saydian-app/admin/v1/partner-agreements` | 合作协议草稿与历史版本 | admin: SUPER_ADMIN | 无 | {items}；最多100版本 | 仅SUPER_ADMIN |
| `POST /api/saydian-app/admin/v1/partner-agreements/draft` | 保存可编辑协议草稿 | admin: SUPER_ADMIN | {id?,updatedAt?,title,version,content} | 草稿；已发布正文禁止修改 | 仅SUPER_ADMIN；草稿不会自动生效 |
| `POST /api/saydian-app/admin/v1/partner-agreements/:id/publish` | 发布合作协议版本 | admin: SUPER_ADMIN | path:id；id为协议UUID；{contentSha256} | 当前已发布版本；其他版本停用 | 仅SUPER_ADMIN；所有伙伴后续业务须同意当前已发布版本 |
| `GET /api/saydian-app/admin/v1/partner-agreements/:id/acceptances` | 查看协议阅读与签署记录 | admin: SUPER_ADMIN | path:id；id为协议UUID | {items}；账户、首次阅读/同意时间、会话、IP、客户端；最多1000 | 仅SUPER_ADMIN |
| `GET /api/saydian-app/admin/v1/ring-firmware` | 后台固件目录 | admin: SUPER_ADMIN, APP_OPERATIONS | 无 | {entries}；原厂固件包packageModel可为空 | 后台审计权限 |
| `POST /api/saydian-app/admin/v1/ring-firmware` | 暂存原厂固件 | admin: SUPER_ADMIN, APP_OPERATIONS | file:file?；multipart 文件与目标、packageModel、版本、证据、摘要 | 草稿固件 | 指定型号与原厂包配对；文件SHA-256匹配 |
| `PUT /api/saydian-app/admin/v1/ring-firmware/:id` | 暂停或启用固件 | admin: SUPER_ADMIN, APP_OPERATIONS | path:id；{enabled} | 对应固件 | 启用要求相应平台真机记录及精确升级路径、原厂包与文件摘要校验 |
| `GET /api/saydian-app/admin/v1/ring-engagement` | 分享与关爱的聚合结果和举报 | admin: SUPER_ADMIN, APP_OPERATIONS, CUSTOMER_SERVICE | query:product?；无 | {usage,reports} | 后台权限；聚合结果 |
| `DELETE /api/saydian-app/admin/v1/ring-engagement/reports/:id` | 移除已举报的问候 | admin: SUPER_ADMIN, APP_OPERATIONS, CUSTOMER_SERVICE | path:id；无 | {ok} | 后台权限及操作审计 |
| `GET /api/saydian-app/admin/v1/settings/sayheath/features` | Read the five US product version switches | admin: SUPER_ADMIN | 无请求体 | 对象 | 核心服务 |
| `POST /api/saydian-app/admin/v1/settings/sayheath/features/:feature` | Publish an audited change to one exact version switch | admin: SUPER_ADMIN | path:feature；无请求体 | 对象 | 核心服务 |

## 品牌伙伴平台接口（51）

| 方法与路径 | 用途 | 鉴权/角色 | 参数与请求 | data / 返回 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `GET /api/saydian-app/vip/v1/health-analysis/availability` | 战略伙伴大屏入口状态 | partner | 无 | {enabled}；默认关闭 | 当前启用distribution-1等级 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/profile` | 检查大屏必填资料 | partner | path:memberId；会员 UUID | 缺项、已有资料、可否补全 | 当前角色和归属校验、访问审计 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis` | 所属会员健康大屏聚合 | partner | path:memberId，query:days；memberId=会员UUID；days=7/30/90 | HealthScreenResponse：完整周期、数据质量、评分及分析；no-store | 当前战略伙伴等级及会员归属；访问审计；功能开关 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/updates` | 检查会员指标更新 | partner | path:memberId，query:days；memberId；days=7/30/90 | 分组计数、更新时间；不返回测量值；可见页面每10秒检查 | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/references` | 手动参考测量历史 | partner | path:memberId，query:cursor；memberId；cursor可选 | 每页50条，包含撤销历史；来源由录入者声明；no-store | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `POST /api/saydian-app/vip/v1/members/:memberId/health-analysis/references` | 追加手动参考测量 | partner | path:memberId；metric、measuredAt含时区、unit、values、method、context、requestKey | 幂等追加参考值；不修改原始HealthRecord或设备；不自动调用AI | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `POST /api/saydian-app/vip/v1/members/:memberId/health-analysis/references/:referenceId/void` | 撤销参考测量 | partner | path:memberId，path:referenceId；memberId、referenceId；reason需5至200字 | 保留历史和首次撤销理由；后续聚合排除；不覆盖历史分析快照 | 每次检查当前角色/等级/会员归属和功能开关；访问及变更审计 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/records` | 所属会员大屏记录分页 | partner | path:memberId，query:*；memberId；days、metric、cursor可选 | {items,nextCursor}；每页50；测量时间倒序；no-store | 逐次复核等级和归属；访问审计 |
| `POST /api/saydian-app/vip/v1/members/:memberId/health-analysis/analyses` | 申请或复用所属会员大屏分析 | partner | path:memberId；{days,inputDigest:SHA256,requestKey:UUID} | MemberAnalysisResult；事务扣次及Outbox；等价输入复用；no-store | 当前等级/归属、会员当前同意、报告次数及千问配置 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/cardiovascular/profile` | 读取心血管风险资料 | partner | path:memberId；无请求体 | CardiovascularProfile；四项资料、版本及编辑权限；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计 |
| `PATCH /api/saydian-app/vip/v1/members/:memberId/health-analysis/cardiovascular/profile` | 保存心血管风险资料 | partner | path:memberId；{answers:{smoking,diabetes,treated,priorCvd},expectedRevision}；答案为布尔值或 null | CardiovascularProfile；并发修改返回409 | 中国站心血管报告开关、当前大屏访问及归属权限、审计；仅会员本人和超级管理员可修改 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/cardiovascular/risk-age` | 获取 Framingham 心血管风险评估 | partner | path:memberId，query:*；days=7/30/90；pressureKey 可选；选用气泵手表时可传 restingConfirmed=true；20～29岁须明确cancerHistory=false后计算30年风险，未知不估算 | CardiovascularView；风险、年龄区间、血压依据、缺项、报告状态、摘要与生成资格；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；确定性计算，不调用模型 |
| `POST /api/saydian-app/vip/v1/members/:memberId/health-analysis/cardiovascular/reports` | 生成或复用 AI 心血管报告 | partner | path:memberId；{days,inputDigest,requestKey,pressureKey?,restingConfirmed?,cancerHistory?}；年轻模型需与当前评估回答一致 | CardiovascularReport；同摘要复用，失败返还；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；当前健康 AI 授权和报告次数 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/cardiovascular/reports/:reportId` | 查询 AI 心血管报告 | partner | path:memberId，path:reportId；reportId=报告UUID | CardiovascularReport；READY 才包含正文和证据；no-store | 中国站心血管报告开关、当前大屏访问及归属权限、审计；读取前复核当前授权 |
| `GET /api/saydian-app/vip/v1/members/:memberId/health-analysis/analyses/:id` | 读取所属会员大屏分析 | partner | path:memberId，path:id；memberId、id均UUID | MemberAnalysisResult；READY才含正文；no-store | 重新检查等级、归属和授权；访问审计 |
| `POST /api/saydian-app/vip/v1/auth/member-login` | 兑换会员一次性伙伴登录凭证 | public | {ticket,codeVerifier} | {token,expiresAt}；同一凭证只成功一次；浏览器PKCE验证防止他人转发链接切换账户 | 核对原会员会话、账户绑定、有效期及账户版本；支持微信H5授权后进入 |
| `GET /api/saydian-app/vip/v1/agreement` | 查看当前已发布合作协议 | partner | 伙伴会话 | {agreement,accepted,viewedAt?,acceptedAt?}；首次阅读登记；草稿不返回 | 无已发布版本时不阻断现有使用 |
| `POST /api/saydian-app/vip/v1/agreement/accept` | 同意当前合作协议 | partner | {agreementId,contentSha256,agreed:true} | {accepted,acceptedAt}；版本/hash匹配并已读取；重复不新增签署 | 发布版本锁；不可变签署记录与审计 |
| `POST /api/saydian-app/vip/v1/auth/login` | 品牌伙伴登录 | public | {username,password}；每IP每分钟10次；独立伙伴会话 | {token,expiresAt,user,mustChangePassword}；后台新建及重置密码后必须先改密；停用或改密后旧会话失效 | 品牌伙伴已开通 |
| `GET /api/saydian-app/vip/v1/public/certificate/:code` | 核验赛电电子授权证书 | public | path:code；code为公开推广码；公开只读 | 授权方、伙伴名称/编号、当前合作等级、启用状态、登记日期；不返回联系方式、账号、余额或内部ID | 主库当前状态；停用即时失效 |
| `GET /api/saydian-app/vip/v1/public/promotion/:code` | 验证品牌伙伴推广来源 | public | path:code；code为伙伴推广码；公开只读 | {name,partnerCode,noticeVersion,notice}；失效返回404 | 品牌伙伴启用 |
| `GET /api/saydian-app/vip/v1/auth/me` | 当前品牌伙伴账户 | partner | 本人伙伴会话 | 身份、账号、等级及mustChangePassword；不返回资金账户或密码哈希 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/vip/v1/auth/logout` | 退出品牌伙伴平台 | partner | 本人伙伴会话 | {loggedOut:true}；吊销当前会话 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/vip/v1/auth/change-password` | 修改品牌伙伴密码 | partner | {currentPassword,newPassword,confirmPassword}；新密码至少10字符且UTF-8不超过72字节，不得与旧密码相同；每分钟5次 | {token,expiresAt,mustChangePassword:false}；原密码验证、行锁、更新密码与撤销旧会话及创建新会话同事务；新token替换本地会话 | 本人伙伴会话；未改初始密码时仅开放me/logout/change-password，其余业务403 PARTNER_PASSWORD_CHANGE_REQUIRED；旧账户默认不强制改密 |
| `GET /api/saydian-app/vip/v1/dashboard` | 品牌伙伴平台概览 | partner | 本人伙伴会话 | 账户、可消费余额、保证金、会员数量、订单数量、累计采购金额 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/promotion` | 品牌伙伴专属推广二维码 | partner | 本人伙伴会话 | {name,partnerNo,promotionCode,linkUrl,qrDataUrl,active}；链接指向H5注册 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/certificate` | 查看与打印电子授权证书 | partner | 本人伙伴会话 | 赛电授权数据、当前等级/状态、核验链接和二维码；随账户启用状态有效 | 主库当前伙伴账户 |
| `GET /api/saydian-app/vip/v1/members` | 所属会员列表 | partner | query:search?，query:page?；search?、page?；当前会话决定伙伴身份 | {items,total,page,pageSize,canViewMemberHealth}；头像、昵称、性别、联系方式、会员编号、设备数和注册时间；仅战略合作伙伴返回birthday/heightCm/weightKg及健康记录数，未知保留null；不返回HealthProfile或测量值 | 主库；每次读取当前伙伴等级和会员归属；列表读取审计成功后返回 |
| `GET /api/saydian-app/vip/v1/members/:id/profile` | 所属会员资料与健康档案 | partner | path:id；id为会员UUID | 基本资料；仅战略合作伙伴返回生日、身高、体重、HealthProfile，读取审计成功后返回 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/members/:id/health-summary` | 所属会员健康摘要 | partner | path:id；id为会员UUID | 按指标统计数量与首末时间；未知值不补零 | 仅当前启用战略合作伙伴；读取当次数据库等级，其他等级403 |
| `GET /api/saydian-app/vip/v1/members/:id/health-records` | 所属会员历史健康记录 | partner | path:id，query:page?，query:pageSize?；id为会员UUID、page?、pageSize?（最多100） | {items,total,page,pageSize}；保留原始历史记录；写敏感读取审计 | 仅当前启用战略合作伙伴；读取当次数据库等级，其他等级403 |
| `GET /api/saydian-app/vip/v1/members/:id/devices` | 所属会员设备 | partner | path:id；id为会员UUID | {items}；设备身份单向显示，不暴露内部硬件指纹 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/members/:id/reports` | 所属会员健康报告列表 | partner | path:id，query:page?；id为会员UUID、page? | {items,total,page,pageSize}；当前会员归属限制 | 仅当前启用战略合作伙伴；读取当次数据库等级，其他等级403 |
| `GET /api/saydian-app/vip/v1/reports/:id` | 所属会员健康报告详情 | partner | path:id；id为报告UUID | 报告摘要与READY状态内容；其他状态不提供完整内容；写读取审计 | 仅当前启用战略合作伙伴；读取当次数据库等级，其他等级403 |
| `GET /api/saydian-app/vip/v1/health-records/:id/ecg` | 所属会员心电波形附件 | partner | path:id；id为健康记录UUID；伙伴会话 | 私有gzip字节流；no-store及SHA256/采样元数据；先审计后读取 | 仅当前启用战略合作伙伴；私有对象存储已配置 |
| `GET /api/saydian-app/vip/v1/devices/:id/connections` | 所属设备连接记录 | partner | path:id，query:page?；id为设备UUID、page? | {items,total,page,pageSize}；不返回原始报文 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/devices/:id/measurements` | 所属设备测量记录 | partner | path:id，query:page?，query:pageSize?；id为设备UUID、page?、pageSize? | {items,total,page,pageSize}；兼容历史设备标识；写读取审计 | 仅当前启用战略合作伙伴；读取当次数据库等级，其他等级403 |
| `GET /api/saydian-app/vip/v1/products` | 品牌伙伴采购商品 | partner | query:search?，query:page?，query:pageSize?，query:categoryId?；search?、page默认1、pageSize默认10/最大100、categoryId可选UUID或uncategorized（上级含后代） | {items,total,page,pageSize,categories,level}；仅当前等级已设置有效合作价的SKU；库存≤0仍展示SKU及价格但purchasable=false，全部缺货的商品仍计入总数；无有效合作价SKU的商品不进入列表与总数；筛选后按商品分页，不返回成本或其他等级价格 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/vip/v1/quote` | 计算品牌伙伴采购报价 | partner | {items:[{skuId,quantity}]} | PartnerQuote：等级、商品行、合作价、运费、总额和fingerprint；任一请求SKU库存≤0拒绝新报价 | 主库；伙伴身份与会员/员工推广隔离 |
| `POST /api/saydian-app/vip/v1/orders` | 余额支付创建品牌伙伴采购订单 | partner | PartnerCheckoutInput：items、address、expectedQuote、idempotencyKey、buyerRemark? | 订单及成功余额凭证；扣款/账本/付款库存/ERP任务同事务；新订单再次校验SKU库存>0，库存耗尽、余额不足或报价变化不部分扣款；已成功同参幂等请求即使缺货仍返回原订单 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/orders` | 品牌伙伴采购订单列表 | partner | query:page?；page? | {items,total,page,pageSize}；仅本人采购交易 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/orders/:id` | 品牌伙伴采购订单详情 | partner | path:id；id为订单UUID | 成交等级/合作价快照、收货信息、付款、售后及ERP状态 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/orders/:id/processing` | 同步采购订单ERP状态、物流与处理明细 | partner | path:id；id为本人订单UUID | {erpStatus,orderStatus,shipments,items,state,syncedAt,truncated}；一分钟幂等缓存；最多最近300操作日志 | 订单partnerId限定；聚水潭orders.single.query与order.action.query已授权；仅真实Sent/运单推进履约，不改财务终态 |
| `GET /api/saydian-app/vip/v1/orders/:id/logistics` | 品牌伙伴采购发货与物流 | partner | path:id；id为订单UUID | {items}；物流公司/单号/发货时间/筛选后的实际轨迹，不透出ERP原始响应 | ERP或总后台真实发货记录 |
| `GET /api/saydian-app/vip/v1/wallet` | 品牌伙伴资金账户 | partner | 本人伙伴会话 | 消费余额和保证金分别以整数分返回 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/ledger` | 品牌伙伴资金流水 | partner | query:account?，query:page?；account?:BALANCE\|DEPOSIT、page? | 不可变资金记录、变动金额、变动后余额和业务引用 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/payment-capabilities` | 品牌伙伴充值支付能力 | partner | 本人伙伴会话 | 各渠道enabled与不可用原因；不返回商户凭据 | 共享商城支付配置 |
| `POST /api/saydian-app/vip/v1/recharges` | 创建品牌伙伴在线充值 | partner | {amountCents,channel:wechat_native\|alipay_page\|alipay_wap,idempotencyKey} | 充值单与原支付关系；重复请求不重发支付，验证确认后一次入账 | 已配置微信Native或支付宝 |
| `GET /api/saydian-app/vip/v1/recharges` | 品牌伙伴充值记录 | partner | query:page?；page? | {items,total,page,pageSize}；仅本人充值 | 主库；伙伴身份与会员/员工推广隔离 |
| `GET /api/saydian-app/vip/v1/recharges/:id` | 核对品牌伙伴充值结果 | partner | path:id；id为充值UUID | 充值单与payment；服务端查单或回调决定是否入账 | 原支付渠道可查询 |
| `POST /api/saydian-app/vip/v1/recharges/:id/payment` | 继续原品牌伙伴充值 | partner | path:id；id为充值UUID；本人伙伴会话 | 原支付关系与唤起参数；结果未知时保留原关系，不新建支付 | 主库；伙伴身份与会员/员工推广隔离 |

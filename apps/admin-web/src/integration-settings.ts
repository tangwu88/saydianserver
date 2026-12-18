import { normalizeAlipayKey } from '@saydian/app-contracts';

export type IntegrationRow = { key: string; state: string; publicConfig?: Record<string, unknown>; hasSecret?: boolean; verificationStatus?: string; lastCheckedAt?: string | null; lastError?: string | null; updatedAt?: string };
export type ConfigField = { key: string; label: string; hint: string; secret?: boolean; required?: boolean; kind?: 'text' | 'url' | 'pem' | 'list' | 'boolean'; advanced?: boolean; options?: { label: string; value: string }[]; defaultValue?: string; providers?: string[] };
export type IntegrationDefinition = { key: string; title: string; group: string; short: string; purpose: string; prepare: string; note?: string; readOnly?: boolean; deployment?: boolean; fields: ConfigField[] };
const p = (key: string, label: string, hint: string, extra: Partial<ConfigField> = {}): ConfigField => ({ key, label, hint, ...extra });
const s = (key: string, label: string, hint: string, extra: Partial<ConfigField> = {}): ConfigField => p(key, label, hint, { secret: true, required: true, ...extra });
const provider = (value: string, label: string) => p('provider', '接入方式', '仅列出当前系统已经支持的方式；未选择时保留服务器配置。', { required: true, options: [{ value, label }] });
const url = (key: string, label: string, hint: string, extra: Partial<ConfigField> = {}) => p(key, label, hint, { kind: 'url', ...extra });
const appIdentity = [s('appId', '应用编号（AppID）', '从对应微信应用的开发资料中复制；不同类型应用不能混用。'), s('appSecret', '应用密钥（AppSecret）', '由该微信应用的管理员提供，不是微信登录密码。')];
export const integrationDefinitions: IntegrationDefinition[] = [
  { key: 'wechat_mini', title: '商城微信小程序', group: '登录与消息', short: '小', purpose: '配置微信小程序登录，并单独控制小程序支付。', prepare: '准备微信公众平台小程序 AppID 和 AppSecret，源码 manifest.json 与开发者工具须使用同一 AppID。', note: '凭证加密保存且不回显。支付还需在“微信支付（H5 / 小程序）”填写同一小程序 AppID 和商户资料，并在微信商户平台绑定。域名清单仅作配置交接，必须同时在微信公众平台设置；保存此页不会替你更改微信平台。已有小程序账号时更换 AppID 需独立核验。', fields: [
    ...appIdentity,
    p('paymentEnabled', '启用小程序支付', '默认关闭；商户关联和登录、支付 AppID 一致后再启用。', { kind: 'boolean', defaultValue: 'false' }),
    p('requestDomains', 'request 合法域名', '一行一个域名，例如 app.saydian.cn；在微信公众平台同步设置，不含协议或路径。', { kind: 'list' }),
    p('uploadDomains', 'uploadFile 合法域名', '售后图片上传使用 app.saydian.cn，在微信公众平台同步设置。', { kind: 'list' }),
    p('downloadDomains', 'downloadFile 合法域名', '商品和海报图片实际使用的域名，在微信公众平台同步设置。', { kind: 'list' }),
  ] },
  { key: 'sms', title: '短信验证码', group: '登录与消息', short: '短', purpose: '发送注册、登录和绑定手机的验证码。', prepare: '阿里云直连需准备 RAM 用户的 AccessKey ID、AccessKey Secret、已审核通过的短信签名名称和验证码模板 Code；模板变量必须为 code。也可继续使用现有短信中转接口。', note: '请使用仅有短信发送权限的 RAM 用户，不要使用阿里云主账号 AccessKey。保存不会发送测试短信；首次真实发送成功后才会显示验证通过。', fields: [
    p('provider', '接入方式', '阿里云直连会由本服务调用官方 SendSms 接口；短信中转接口用于兼容现有服务。', { required: true, defaultValue: 'aliyun', options: [{ value: 'aliyun', label: '阿里云短信（直连）' }, { value: 'webhook', label: '短信中转接口' }] }),
    s('accessKeyId', 'AccessKey ID', '从阿里云 RAM 用户的 AccessKey 中复制；不要填写账号名。', { providers: ['aliyun'] }),
    s('accessKeySecret', 'AccessKey Secret', '与上方 AccessKey ID 配套，仅加密保存在服务端且不会回显。', { providers: ['aliyun'] }),
    p('signName', '短信签名名称', '填写阿里云短信控制台中已审核通过的签名名称，不包含【】。', { required: true, providers: ['aliyun'] }),
    p('templateCode', '验证码模板 Code', '填写已审核通过且变量名为 code 的模板 Code，例如 SMS_123456789。', { required: true, providers: ['aliyun'] }),
    url('webhookUrl', '短信发送地址', '由维护人员提供的 HTTPS 地址；不在地址中放入密钥。', { required: true, providers: ['webhook'] }),
    s('webhookToken', '访问令牌', '用于验证短信发送请求，由短信接口维护人员提供。', { providers: ['webhook'] }),
  ] },
  { key: 'email_otp', title: '邮箱验证码', group: '登录与消息', short: '邮', purpose: '发送注册、登录及找回密码的邮箱验证码。', prepare: '阿里云需准备已验证的发信地址、所在区域及仅有邮件发送权限的RAM AccessKey；原SMTP和中转配置可继续使用。', note: '先保存配置并发送测试邮件；确认收到后，再开启“已完成投递验收”并保存。修改区域、发信人或凭证后需重新验收；保存不会自动发送邮件。', fields: [
    p('provider', '接入方式', '阿里云使用SingleSendMail API直连，不使用SMTP密码；已有配置保持不变。', { required: true, defaultValue: 'webhook', options: [{ value: 'aliyun_dm', label: '阿里云邮件推送（API直连）' }, { value: 'wecom_smtp', label: '企业微信邮箱' }, { value: 'webhook', label: '邮件发送接口' }] }),
    s('accessKeyId', 'AccessKey ID', '阿里云RAM用户凭证；与短信凭证分别保存。', { providers: ['aliyun_dm'] }),
    s('accessKeySecret', 'AccessKey Secret', '仅加密保存，不回显，不要填写SMTP密码。', { providers: ['aliyun_dm'] }),
    p('accountName', '阿里云发信地址', '填写邮件推送控制台中已验证、触发邮件类型的完整发信地址。', { required: true, providers: ['aliyun_dm'] }),
    p('regionId', '发信区域', '必须与阿里云邮件推送控制台区域一致，接口地址由系统固定选择。', { required: true, defaultValue: 'cn-hangzhou', providers: ['aliyun_dm'], options: [{ value: 'cn-hangzhou', label: '华东1（杭州）' }, { value: 'ap-southeast-1', label: '新加坡' }, { value: 'ap-southeast-2', label: '悉尼' }, { value: 'us-east-1', label: '美国（弗吉尼亚）' }, { value: 'eu-central-1', label: '德国（法兰克福）' }] }),
    p('fromAlias', '发信人名称', '收件人看到的名称，1至14个字符。', { required: true, defaultValue: 'Say Ring', providers: ['aliyun_dm'] }),
    p('fromAddress', '发件邮箱', '完整的企业邮箱地址，例如 support@saydian.com；使用腾讯企业邮 SMTP 加密连接。', { required: true, providers: ['wecom_smtp'] }),
    s('smtpPassword', '客户端专用密码', '在该邮箱的设置中获取，由你本人填写；不要填企业微信管理员密码。', { providers: ['wecom_smtp'] }),
    url('webhookUrl', '邮件发送地址', '由邮件服务维护人员提供的 HTTPS 地址；地址中不要包含账号或密钥。', { required: true, providers: ['webhook'] }),
    s('webhookToken', '访问令牌', '用于验证邮件发送请求，仅加密保存在服务端。', { providers: ['webhook'] }),
    p('deliveryVerified', '已完成投递验收', '只有已用测试邮箱确认验证码可以真实送达后才能开启。', { kind: 'boolean', required: true, defaultValue: 'false' }),
  ] },
  { key: 'wechat_login', title: '原有 App 微信登录', group: '登录与消息', short: '微', purpose: '保留原有 App 的微信登录配置。', prepare: '使用原有 App 的微信开放平台移动应用 AppID 和 AppSecret。中文版请使用独立配置入口。', fields: appIdentity },
  { key: 'cn_wechat_login', title: '赛电中文版 App 微信登录', group: '登录与消息', short: '中', purpose: '仅供简体中文版 cc.saidian.app 微信授权及手机号绑定使用。', prepare: '填写对应移动应用 AppID wxc9426c8d822c1302 和该应用的 AppSecret。', note: '不读取或覆盖原有 App 微信登录配置。包名 cc.saidian.app，当前安卓测试签名 fce2ce59c03162ec279e2ea562f19db5；正式签名变化时需同步开放平台。', fields: appIdentity },
  { key: 'wechat_official', title: '商城微信登录', group: '登录与消息', short: '商', purpose: '在微信内打开商城时使用公众号网页授权。', prepare: '准备公众号 AppID、AppSecret 和授权返回地址；公众号网页授权域名需由维护人员核对。', note: '返回地址须与服务器配置的商城地址同源，不带问号参数或 #。要使用微信内支付，还需与微信支付中的公众号 AppID 一致。', fields: [...appIdentity, url('redirectUri', '授权返回地址', '由维护人员提供的商城授权返回页面地址，不是接口地址。', { required: true })] },
  { key: 'push', title: 'App 消息推送', group: '登录与消息', short: '推', purpose: '通过极光推送向手机发送通知。', prepare: '准备极光推送应用的 AppKey 和 Master Secret，并确认 App 已接入同一推送应用。', note: '保存后需要维护人员重启消息任务服务才能加载新配置。此页不发送测试通知。', fields: [provider('jpush', '极光推送'), s('appKey', '应用标识（AppKey）', '从极光应用资料复制。'), s('masterSecret', '服务端密钥（Master Secret）', '从同一极光应用资料复制，仅在服务器使用。')] },
  { key: 'say_ring_push', title: 'Say Ring 极光推送', group: '登录与消息', short: '戒', purpose: '只向 Say Ring（cn.saydian.ring）发送通知，不与其他 App 的推送身份混用。', prepare: '在极光控制台为 Android 包名 cn.saydian.ring 创建或选择独立应用，准备该应用的 AppKey 和 Master Secret。', note: 'AppKey 还必须写入 Say Ring 安装包的受保护构建配置；后台与安装包必须使用同一个极光应用。保存后需要维护人员重启消息任务服务，此页不会主动发送测试通知。', fields: [provider('jpush', '极光推送'), s('appKey', 'Say Ring AppKey', '从包名 cn.saydian.ring 对应的极光应用资料复制。'), s('masterSecret', 'Say Ring Master Secret', '仅供服务端调用极光接口，加密保存且不会回显。')] },
  { key: 'saydian_cn_push', title: '赛电SayDian 极光推送', group: '登录与消息', short: '赛', purpose: '仅向赛电SayDian（cc.saidian.app）注册设备发送通知，与Say Ring及其他App分开。', prepare: '准备安卓包名cc.saidian.app对应极光应用的AppKey和Master Secret，必须与安装包配置一致。', note: '当前未启用系统推送；不填写或不启用时，分享和关爱仍可使用站内消息。未来保存并启用后由维护人员重启消息任务服务，不使用Say Ring或其他App密钥，也不补发此前未启用期间的通知。', fields: [provider('jpush', '极光推送'), s('appKey', '赛电SayDian AppKey', '须与cc.saidian.app正式包使用的AppKey一致。'), s('masterSecret', '赛电SayDian Master Secret', '仅在服务器加密保存，不会回显。')] },
  { key: 'wechat_pay', title: '微信支付（H5 / 小程序）', group: '支付收款', short: '付', purpose: '接收商城网页和小程序的微信付款并处理退款。', prepare: '准备微信商户号、商户证书序列号、商户私钥、微信平台公钥及编号、API v3 密钥，以及公众号或小程序 AppID。', note: '此处保留现有 H5、小程序和扫码支付资料，不供手机 App 支付读取。小程序登录凭证请在“商城微信小程序”中单独配置。', fields: [
    s('merchantId', '微信商户号', '商户收款账户编号，不是 AppID。'), s('serialNo', '商户证书序列号', '与下面商户私钥配套的证书序列号。'),
    s('apiV3Key', 'API v3 密钥', '微信商户平台设置的 32 字节密钥，不是商户登录密码。'),
    s('privateKeyPem', '商户私钥', '粘贴完整 PEM 内容，包括 BEGIN / END 两行。', { kind: 'pem' }),
    s('platformSerialNo', '微信平台公钥编号或证书序列号', '须与下面用于验证微信通知的公钥匹配。'), s('platformPublicKeyPem', '微信平台公钥', '不是商户私钥。粘贴完整公钥或平台证书 PEM。', { kind: 'pem' }),
    s('appIdOfficial', '公众号 AppID（微信内 / H5 / 扫码）', '微信内支付应与“商城微信登录”的公众号 AppID 相同。', { required: false }),
    s('appIdApp', '历史 AppID（仅存量交易）', '只用于迁移前已创建 App 交易的查单、关单和退款；新 App 支付不会读取此项。', { required: false, advanced: true }),
    s('appIdMini', '小程序 AppID', '小程序支付时填写，须与“商城微信小程序”的 AppID 一致。', { required: false }), s('appSecretMini', '历史小程序 AppSecret', '仅保留历史资料；新小程序登录请在“商城微信小程序”中配置。', { required: false, advanced: true }),
    url('notifyUrl', '付款通知地址', '通常留空，由服务器生成；自定义时请由维护人员核对。', { advanced: true }), url('refundNotifyUrl', '退款通知地址', '通常留空，由服务器生成。', { advanced: true }),
  ] },
  { key: 'wechat_pay_app', title: 'App 微信支付', group: '支付收款', short: '微', purpose: '仅接收手机 App 内发起的微信付款并处理退款。', prepare: '准备移动应用对应的微信商户号、移动应用 AppID、商户私钥、平台公钥和 API v3 密钥。', note: '默认未配置，不读取也不回退使用“微信支付（H5 / 小程序）”中的任何凭据。', fields: [
    s('merchantId', '微信商户号', 'App 收款使用的商户号。'), s('serialNo', '商户证书序列号', '与 App 支付商户私钥配套。'),
    s('apiV3Key', 'API v3 密钥', 'App 支付商户平台设置的 32 字节密钥。'),
    s('privateKeyPem', '商户私钥', '粘贴完整 PEM 内容，包括 BEGIN / END 两行。', { kind: 'pem' }),
    s('platformSerialNo', '微信平台公钥编号或证书序列号', '须与用于验证 App 支付通知的公钥匹配。'),
    s('platformPublicKeyPem', '微信平台公钥', '用于验证 App 支付响应和回调。', { kind: 'pem' }),
    s('appIdApp', '移动应用 AppID', '微信开放平台中与当前 App 包名和签名匹配的 AppID。'),
    url('notifyUrl', 'App 付款通知地址', '通常留空，由服务器生成 App 专用地址。', { advanced: true }),
    url('refundNotifyUrl', 'App 退款通知地址', '通常留空，由服务器生成 App 专用地址。', { advanced: true }),
  ] },
  { key: 'alipay', title: '支付宝支付（H5）', group: '支付收款', short: '支', purpose: '支持商城网页支付宝付款、退款和支付通知验证。', prepare: '准备支付宝开放平台网页应用编号、应用私钥和支付宝公钥，确认已开通网页支付产品。', note: '此处保留现有 H5 支付资料，不供手机 App 支付读取。', fields: [s('appId', '支付宝应用编号（AppID）', '从支付宝开放平台网页应用资料复制。'), s('privateKeyPem', '应用私钥', '可直接粘贴支付宝工具生成的私钥正文，系统自动补齐 PEM；也支持完整 PEM。不能填写公钥。', { kind: 'pem' }), s('publicKeyPem', '支付宝公钥', '直接粘贴支付宝公钥正文或完整 PEM；用于验证支付宝响应和通知，不是应用公钥。', { kind: 'pem' }), url('gateway', '支付网关', '通常留空，使用支付宝官方网关；只有沙箱或特殊接入才修改。', { advanced: true }), url('notifyUrl', '付款通知地址', '通常留空，由服务器生成。', { advanced: true }), url('returnUrl', '非商城支付返回地址', '商城订单始终使用服务器的商城返回页面；此项不改变商城返回地址。', { advanced: true })] },
  {
    key: 'alipay_app',
    title: 'App 支付宝支付',
    group: '支付收款',
    short: '应',
    purpose: '接收手机 App 内发起的支付宝付款并处理退款。',
    prepare: '准备已开通 App 支付产品的自有移动应用编号、应用私钥和支付宝公钥。',
    note: '默认未配置，不读取也不回退使用“支付宝支付（H5）”中的任何凭据。',
    fields: [
      p('appCheckoutEnabled', '接收 App 新付款', '关闭后可引导新订单到网页商城付款。已有付款仍按原渠道查询和处理。', { kind: 'boolean' }),
      s('appId', '移动应用编号（AppID）', '从支付宝开放平台移动应用资料复制。'),
      s('privateKeyPem', '应用私钥', '可直接粘贴支付宝工具生成的私钥正文，系统自动补齐 PEM；也支持完整 PEM。', { kind: 'pem' }),
      s('publicKeyPem', '支付宝公钥', '直接粘贴支付宝公钥正文或完整 PEM；用于验证 App 支付响应和通知，不是应用公钥。', { kind: 'pem' }),
      url('gateway', '支付网关', '通常留空，使用支付宝官方网关。', { advanced: true }),
      url('notifyUrl', 'App 付款通知地址', '通常留空，由服务器生成 App 专用地址。', { advanced: true }),
    ],
  },
  { key: 'apple_iap', title: '苹果应用内购买', group: '支付收款', short: '苹', purpose: '处理 iPhone 的 App Store 应用内购买。', prepare: '请维护人员在服务器配置 App 的 Bundle ID、苹果根证书、验证环境，以及正式环境中的 Apple App ID，然后重启 API。', note: '此页只能保存启用状态。服务器验证资料不能在这里填写；状态开启不代表苹果验证已接通。退款由 App Store 处理。', deployment: true, fields: [] },
  { key: 'wecom', title: '企业微信员工推广', group: '运营与系统', short: '企', purpose: '员工登录、商品推广和推广归属。', prepare: '准备企业 ID、企业微信应用 ID 和应用 Secret，并请企业管理员配置可信域名。这里不是消费者公众号登录，也不是提现打款配置。', note: '服务器已设置商城地址时以服务器为准；保存这里的地址不会覆盖服务器地址。', fields: [s('corpId', '企业 ID', '企业微信管理资料中的 CorpID。'), s('agentId', '应用 ID', '自建应用的 AgentID，通常为数字。'), s('secret', '应用 Secret', '对应自建应用的密钥，不是企业微信登录密码。'), url('storefrontUrl', '商城地址', '填写用户实际访问的商城完整地址。', { required: true }), p('allowedRedirectHosts', '额外允许返回的域名', '一行一个域名，不含 https:// 或页面路径；通常无需额外填写。', { kind: 'list', advanced: true })] },
  { key: 'jushuitan', title: '聚水潭商品与订单', group: '运营与系统', short: '聚', purpose: '同步 ERP 商品、库存、订单、售后及物流。', prepare: '准备聚水潭应用 AppKey、AppSecret、授权访问令牌和店铺编号。请确认已分别取得查询、订单写入和售后写入权限。', note: '令牌到期需要重新授权并替换；系统尚不支持自动续期。填写资料不代表已获得全部业务权限。', fields: [p('shopId', '店铺编号', '订单和售后写入需要准确的聚水潭店铺编号。', { required: true }), s('appKey', '应用 AppKey', '从聚水潭应用资料复制。'), s('appSecret', '应用 AppSecret', '从同一应用资料复制。'), s('accessToken', '授权访问令牌', '店铺授权后取得的 Access Token，不是账号密码。'), url('apiBase', '接口服务器', '通常留空，使用聚水潭官方接口服务器。', { advanced: true }), ...[['sku', '商品查询'], ['inventory', '库存查询'], ['orderUpload', '订单写入'], ['afterSaleUpload', '售后写入'], ['fulfillment', '物流查询']].map(([key, label]) => p(`paths.${key}`, `${label}接口路径`, '通常留空，沿用系统默认；自定义路径必须以 / 开头。', { advanced: true }))] },
  { key: 'ai', title: 'AI 问答与报告', group: '运营与系统', short: 'AI', purpose: '为问答和健康报告提供 AI 服务。', prepare: '准备兼容 Chat Completions 的服务地址、模型 ID 和 API Key；服务地址通常包含 /v1，不要再附加 /chat/completions。', note: '所有支持的服务均通过兼容接口调用。保存不会生成报告或产生模型调用费用。', fields: [provider('openai_compatible', '兼容 Chat Completions 的服务'), url('baseUrl', 'AI 服务地址', '例如服务商提供的 https://服务域名/v1。', { required: true }), p('model', '模型 ID', '填写服务商模型列表返回的实际 ID（例如 qwen3.8-flash），不能填写服务商品牌名。', { required: true }), s('apiKey', '访问密钥（API Key）', '从已开通的模型服务取得。'), p('cycleAiEnabled','Say Ring周期AI解读','独立说明审核发布、供应商匹配且会员授权后才调用；不启用增强预测。',{kind:'boolean'}), p('cycleNoticeVersion','周期AI说明版本','须与已发布的Say Ring专属说明一致。')] },
  { key: 'saydian_cn_cycle_ai', title: '赛电SayDian 生理周期 AI', group: '运营与系统', short: 'CN周期', purpose: '仅控制 cc.saidian.app 生理周期参考解读，与 Say Ring 的配置和授权分开。', prepare: '准备兼容 Chat Completions 的服务地址、模型 ID 和 API Key；服务地址通常包含 /v1，不要再附加 /chat/completions。', note: '所有支持的服务均通过兼容接口调用。保存不会生成报告或产生模型调用费用。', fields: [provider('openai_compatible', '兼容 Chat Completions 的服务'), url('baseUrl', 'AI 服务地址', '例如服务商提供的 https://服务域名/v1。', { required: true }), p('model', '模型 ID', '填写服务商模型列表返回的实际 ID（例如 qwen3.8-flash），不能填写服务商品牌名。', { required: true }), s('apiKey', '访问密钥（API Key）', '从已开通的模型服务取得。'), p('cycleAiEnabled','赛电中文版周期AI解读','独立说明审核发布、供应商匹配且会员授权后才调用；不启用增强预测。',{kind:'boolean'}), p('cycleNoticeVersion','周期AI说明版本','须与已发布的赛电中文版专属说明一致。')] },
  { key: 'object_storage', title: '图片与文件存储', group: '运营与系统', short: '存', purpose: '保存图片、附件和报告文件。', prepare: '准备 S3 兼容存储的服务地址、存储桶名称及访问凭据。请维护人员确认私有文件访问规则。', note: '这里只支持 S3 兼容接入；不是公开文件开关，不填写 CDN 地址或服务器总加密密钥。', fields: [url('endpoint', '存储服务地址', '由存储服务提供的 Endpoint。', { required: true }), p('bucket', '存储桶名称', '填写已创建的存储桶名称。', { required: true }), s('accessKeyId', '访问标识（Access Key）', '请使用仅有该存储桶必要权限的账号。'), s('secretAccessKey', '访问密钥（Secret Key）', '与访问标识配套的密钥。'), p('region', '存储区域', '通常留空，默认 us-east-1；按服务商要求填写。', { advanced: true }), p('forcePathStyle', '使用路径式地址', '仅在存储服务要求时开启，由维护人员确认。', { kind: 'boolean', advanced: true })] },
  { key: 'commerce', title: '统一商城', group: '运营与系统', short: '店', purpose: '商城与 App 共用本系统的商品、订单和会员。', prepare: '日常经营请进入“商城设置”管理运费、优惠和业务规则。商城网站地址由维护人员在服务器设置。', note: '此项为接入说明，不是商城营业开关。改变旧记录状态不能关闭商城，因此这里不提供无效的开关。', readOnly: true, fields: [] },
];

export type IntegrationDraft = { state: string; replaceSecrets: boolean; values: Record<string, string | boolean> };
export function miniPaymentAppIdPayload(value: string): { miniPaymentAppId: string } {
  const appId = value.trim();
  if (!/^wx[A-Za-z0-9]{8,64}$/.test(appId)) throw new Error('请填写以 wx 开头的小程序 AppID。');
  return { miniPaymentAppId: appId };
}
function object(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function get(config: Record<string, unknown>, key: string): unknown { return key.split('.').reduce<unknown>((value, part) => object(value)[part], config); }
function put(config: Record<string, unknown>, key: string, value: unknown): void { const [parent, child] = key.split('.'); if (child) config[parent!] = { ...object(config[parent!]), [child]: value }; else config[key] = value; }
function drop(config: Record<string, unknown>, key: string): void { const [parent, child] = key.split('.'); if (child) { const nested = { ...object(config[parent!]) }; delete nested[child]; config[parent!] = nested; } else delete config[key]; }
export function applicableIntegrationFields(definition: IntegrationDefinition, draft: IntegrationDraft): ConfigField[] {
  const selectedProvider = String(draft.values.provider ?? '');
  return definition.fields.filter(field => !field.providers || field.providers.includes(selectedProvider));
}
export function draftFor(row: IntegrationRow, definition: IntegrationDefinition): IntegrationDraft {
  const values: IntegrationDraft['values'] = {};
  for (const field of definition.fields) { const value = field.secret ? undefined : get(object(row.publicConfig), field.key); values[field.key] = field.kind === 'boolean' ? value == null ? 'inherit' : ['true', '1', 'yes'].includes(String(value).toLowerCase()) ? 'true' : 'false' : Array.isArray(value) ? value.join('\n') : String(value ?? field.defaultValue ?? ''); }
  return { state: row.state || 'UNCONFIGURED', replaceSecrets: false, values };
}
export function integrationStatus(row: IntegrationRow): { label: string; tone: 'success' | 'info' | 'warning' | 'danger' } {
  if (row.state === 'DISABLED') return { label: '已暂停', tone: 'info' };
  if (row.lastError || row.state === 'ERROR') return { label: '需要检查', tone: 'danger' };
  if (row.state === 'CONFIGURED') return row.verificationStatus === 'VERIFIED' && row.lastCheckedAt ? { label: '已通过真实调用', tone: 'success' } : { label: '已启用 · 待验证', tone: 'warning' };
  return { label: row.hasSecret ? '资料已存 · 未启用' : '未配置', tone: 'info' };
}
function safeUrl(value: string): boolean { try { const u = new URL(value); return !u.username && !u.password && !u.hash && (u.protocol === 'https:' || u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)); } catch { return false; } }
function alipayKeyKind(definition: IntegrationDefinition, field: ConfigField): 'private' | 'public' | undefined {
  if (!['alipay', 'alipay_app'].includes(definition.key)) return undefined;
  return field.key === 'privateKeyPem' ? 'private' : field.key === 'publicKeyPem' ? 'public' : undefined;
}
export function validateIntegrationDraft(row: IntegrationRow, definition: IntegrationDefinition, draft: IntegrationDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const activeFields = applicableIntegrationFields(definition, draft);
  const originalProvider = String(get(object(row.publicConfig), 'provider') ?? '');
  const selectedProvider = String(draft.values.provider ?? '');
  if (definition.readOnly) return { _form: '此项目不通过配置表单更改，请使用商城业务设置。' };
  if (!['UNCONFIGURED', 'CONFIGURED', 'DISABLED', 'ERROR'].includes(draft.state)) errors._form = '请选择服务状态。';
  if (definition.key === 'wechat_mini' && draft.replaceSecrets && row.state === 'CONFIGURED') errors._form = '小程序身份需单独核验，请先暂停服务并保存，再替换凭证。';
  if (originalProvider && selectedProvider && selectedProvider !== originalProvider && activeFields.some(f => f.secret) && !draft.replaceSecrets && (row.hasSecret || row.state === 'CONFIGURED')) errors._form = '更换接入方式时必须同时替换整组凭证。';
  if (draft.state === 'CONFIGURED' && activeFields.some(f => f.secret) && !draft.replaceSecrets && !row.hasSecret && row.state !== 'CONFIGURED') errors._form = '尚未保存凭证，请先填写整组凭证；服务器部署的凭证请由维护人员核对。';
  for (const f of activeFields) {
    if (f.secret && !draft.replaceSecrets) continue;
    if (!f.secret && draft.state !== 'CONFIGURED' && draft.values[f.key] === draftFor(row, definition).values[f.key]) continue;
    const value = String(draft.values[f.key] ?? '').trim();
    if (f.required && (f.secret || draft.state === 'CONFIGURED') && !value) { errors[f.key] = `请填写${f.label}`; continue; }
    if (!value) continue;
    if (f.kind === 'url' && !safeUrl(value)) errors[f.key] = '请填写不含账号、密钥或 # 的完整 HTTPS 地址（本地调试允许回环 HTTP）。';
    if (f.key === 'redirectUri' && safeUrl(value) && new URL(value).search) errors[f.key] = '授权返回地址不能带问号参数。';
    if (f.options && !f.options.some(option => option.value === value)) errors[f.key] = '当前方式不在普通配置支持范围，请选择已支持的接入方式。';
    if (definition.key === 'sms' && f.key === 'templateCode' && !/^SMS_[A-Za-z0-9]+$/.test(value)) errors[f.key] = '请填写以 SMS_ 开头的阿里云模板 Code。';
    if (definition.key === 'ai' && f.key === 'model' && !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(value)) errors[f.key] = '请填写服务商返回的模型 ID，不能填写品牌名称。';
    const alipayKind = alipayKeyKind(definition, f);
    if (alipayKind) {
      try { normalizeAlipayKey(value, alipayKind); }
      catch (error) { errors[f.key] = (error as Error).message; }
    } else {
      if (f.kind === 'pem' && !/^-----BEGIN (?:RSA )?(?:PRIVATE KEY|PUBLIC KEY|CERTIFICATE)-----[\s\S]+-----END (?:RSA )?(?:PRIVATE KEY|PUBLIC KEY|CERTIFICATE)-----$/.test(value.replace(/\\n/g, '\n'))) errors[f.key] = '请粘贴完整 PEM 文件内容，包括开头和结尾两行。';
      if (f.key === 'privateKeyPem' && !/BEGIN (?:RSA )?PRIVATE KEY/.test(value)) errors[f.key] = '这里需要私钥，不能填写公钥或证书。';
      if (['publicKeyPem', 'platformPublicKeyPem'].includes(f.key) && /PRIVATE KEY/.test(value)) errors[f.key] = '这里需要公钥或证书，不能填写私钥。';
    }
    if (f.key === 'apiV3Key' && new TextEncoder().encode(value).length !== 32) errors[f.key] = 'API v3 密钥必须为 32 字节。';
    if (f.key.startsWith('appId') && definition.key.startsWith('wechat_') && !/^wx[A-Za-z0-9]{8,64}$/.test(value)) errors[f.key] = '请核对以 wx 开头的微信 AppID。';
    if (f.key === 'agentId' && !/^\d+$/.test(value)) errors[f.key] = '应用 ID 应为数字。';
    if (definition.key === 'email_otp' && ['fromAddress', 'accountName'].includes(f.key) && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)) errors[f.key] = '请填写完整的发信邮箱地址。';
    if (definition.key === 'email_otp' && f.key === 'fromAlias' && ([...value].length >= 15 || /[\r\n<>]/.test(value))) errors[f.key] = '发信人名称应为1至14个字符，不含换行或尖括号。';
    if (f.key.startsWith('paths.') && (!/^\/(?!\/)/.test(value) || /[?#\s]/.test(value))) errors[f.key] = '请输入以单个 / 开头、不含域名或参数的接口路径。';
    if (f.kind === 'list' && value.split(/[\n,，]+/).filter(v => v.trim()).some(v => !/^(?:[a-zA-Z0-9-]+\.)*[a-zA-Z0-9-]+(?::\d+)?$/.test(v.trim()))) errors[f.key] = '每行填写一个域名，不带协议、路径或通配符。';
  }
  if (definition.key === 'wechat_pay' && draft.replaceSecrets && !['appIdMini', 'appIdOfficial'].some(key => String(draft.values[key] ?? '').trim())) errors.appIdOfficial = '请至少填写公众号或小程序 AppID。';
  if (definition.key === 'wechat_mini') for (const key of ['requestDomains', 'uploadDomains', 'downloadDomains']) {
    const domains = String(draft.values[key] || '').split(/[\n,，]+/).filter(value => value.trim());
    if (domains.length > 30 || domains.some(value => !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(value.trim()))) errors[key] = '请输入域名，不含协议、端口、路径或通配符。';
  }
  return errors;
}
export function integrationPayload(row: IntegrationRow, definition: IntegrationDefinition, draft: IntegrationDraft): { state: string; publicConfig: Record<string, unknown>; secrets?: Record<string, string> } {
  const errors = validateIntegrationDraft(row, definition, draft);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const publicConfig = JSON.parse(JSON.stringify(object(row.publicConfig))) as Record<string, unknown>;
  const secrets: Record<string, string> = {};
  const initial = draftFor(row, definition);
  const activeFields = applicableIntegrationFields(definition, draft);
  const originalProvider = String(get(publicConfig, 'provider') ?? '');
  const selectedProvider = String(draft.values.provider ?? '');
  const switchingProvider = Boolean(selectedProvider && selectedProvider !== originalProvider && (originalProvider || draft.replaceSecrets));
  if (switchingProvider) for (const f of definition.fields) if (f.providers && !activeFields.includes(f) && !f.secret) drop(publicConfig, f.key);
  for (const f of activeFields) {
    const raw = draft.values[f.key]; const value = String(raw ?? '').trim();
    if (f.secret) { if (draft.replaceSecrets && value) { const kind = alipayKeyKind(definition, f); secrets[f.key] = kind ? normalizeAlipayKey(value, kind) : value.replace(/\\n/g, '\n'); } continue; }
    // Preserve unshown fields and untouched nulls/nested defaults, including environment fallbacks.
    const persistSelectedProvider = f.key === 'provider' && get(publicConfig, f.key) == null && Boolean(value) && (draft.state === 'CONFIGURED' || draft.replaceSecrets);
    if (raw === initial.values[f.key] && !persistSelectedProvider) continue;
    if (!value && get(publicConfig, f.key) == null) continue;
    put(publicConfig, f.key, f.kind === 'boolean' ? raw === 'inherit' ? null : raw === 'true' : f.kind === 'list' ? value.split(/[\n,，]+/).map(v => v.trim()).filter(Boolean) : value || null);
  }
  return { state: draft.state, publicConfig, ...(draft.replaceSecrets && Object.keys(secrets).length ? { secrets } : {}) };
}

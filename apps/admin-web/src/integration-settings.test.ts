import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { canAdminResource } from '@saydian/app-contracts';
import { applicableIntegrationFields, draftFor, integrationDefinitions, integrationPayload, integrationStatus, miniPaymentAppIdPayload, validateIntegrationDraft, type IntegrationRow } from './integration-settings';

const definition = (key: string) => integrationDefinitions.find(row => row.key === key)!;
const row = (key = 'sms', extra: Partial<IntegrationRow> = {}): IntegrationRow => ({ key, state: 'UNCONFIGURED', publicConfig: {}, ...extra });
const syntheticAlipayKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const syntheticPrivatePem = syntheticAlipayKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim();
const syntheticPublicPem = syntheticAlipayKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString().trim();
function keyBody(pem: string): string { return pem.replace(/-----[^\n]+-----/g, '').replace(/\s/g, ''); }

describe('plain-language integration settings', () => {
  it('pauses new App Alipay checkout without clearing the existing integration', () => {
    const original = row('alipay_app', { state: 'CONFIGURED', hasSecret: true, publicConfig: { notifyUrl: 'https://example.invalid/notify' } });
    const config = definition('alipay_app');
    const draft = draftFor(original, config);
    draft.values.appCheckoutEnabled = 'false';
    expect(integrationPayload(original, config, draft)).toEqual({
      state: 'CONFIGURED',
      publicConfig: { notifyUrl: original.publicConfig?.notifyUrl, appCheckoutEnabled: false },
    });
  });
  it('supplements only mini AppID without sending empty merchant credentials or state', () => {
    expect(miniPaymentAppIdPayload(' wxSyntheticMini001 ')).toEqual({miniPaymentAppId:'wxSyntheticMini001'});
    expect(() => miniPaymentAppIdPayload('')).toThrow();
  });
  it('covers all built-in services without conflating official and native WeChat', () => {
    expect(new Set(integrationDefinitions.map(d => d.key)).size).toBe(20);
    expect(definition('saydian_cn_cycle_ai').purpose).toContain('cc.saidian.app');
    expect(definition('saydian_cn_cycle_ai').fields.find(f => f.key === 'apiKey')?.secret).toBe(true);
    expect(definition('cn_wechat_login').purpose).toContain('cc.saidian.app');
    expect(definition('cn_wechat_login').fields.find(f => f.key === 'appSecret')?.secret).toBe(true);
    expect(definition('wechat_official').fields.some(f => f.key === 'redirectUri')).toBe(true);
    expect(definition('wechat_login').fields.some(f => f.key === 'redirectUri')).toBe(false);
    expect(definition('say_ring_push').prepare).toContain('cn.saydian.ring');
    expect(definition('saydian_cn_push').prepare).toContain('cc.saidian.app');
    expect(definition('saydian_cn_push').purpose).toContain('与Say Ring及其他App分开');
    expect(definition('wechat_mini').fields.find(f => f.key === 'appSecret')?.secret).toBe(true);
    expect(definition('wechat_mini').fields.find(f => f.key === 'paymentEnabled')?.defaultValue).toBe('false');
  });
  it('does not let a saved status masquerade as a successful provider call', () => {
    expect(integrationStatus(row('sms', { state: 'CONFIGURED' })).label).toContain('待验证');
    expect(integrationStatus(row('sms', { hasSecret: true })).label).toContain('未启用');
    expect(integrationStatus(row('sms', { state: 'CONFIGURED', verificationStatus: 'VERIFIED' })).tone).not.toBe('success');
    expect(integrationStatus(row('sms', { state: 'CONFIGURED', verificationStatus: 'VERIFIED', lastCheckedAt: '2026-09-09T00:00:00Z' })).tone).toBe('success');
  });
  it('shows failures and disabled state accurately', () => {
    expect(integrationStatus(row('sms', { state: 'ERROR' })).label).toBe('需要检查');
    expect(integrationStatus(row('sms', { state: 'CONFIGURED', lastError: 'synthetic failure' })).tone).toBe('danger');
    expect(integrationStatus(row('sms', { state: 'DISABLED', lastError: 'old failure' })).label).toBe('已暂停');
  });
  it('never reads secret-looking public values into credential inputs', () => {
    const draft = draftFor(row('ai', { publicConfig: { apiKey: 'should-not-be-echoed' } }), definition('ai'));
    expect(draft.values.apiKey).toBe(''); expect(draft.replaceSecrets).toBe(false);
  });
  it('omits secret writes and clearSecrets by default, retaining state', () => {
    const original = row('sms', { state: 'DISABLED', hasSecret: true, publicConfig: { provider: 'webhook', opaqueOption: { retain: [1, 2] } } });
    const draft = draftFor(original, definition('sms')); draft.values.webhookUrl = 'https://example.com/sms';
    const payload = integrationPayload(original, definition('sms'), draft);
    expect(payload.state).toBe('DISABLED'); expect(payload).not.toHaveProperty('secrets'); expect(payload).not.toHaveProperty('clearSecrets');
    expect(payload.publicConfig.opaqueOption).toEqual({ retain: [1, 2] });
  });
  it('preserves unedited nested and unknown public settings even from a Vue proxy', () => {
    const original = reactive(row('jushuitan', { publicConfig: { paths: { sku: '/custom/sku', unknown: '/leave/me' }, extra: { x: 3 } } }));
    const draft = draftFor(original, definition('jushuitan')); draft.values['paths.orderUpload'] = '/custom/order';
    const payload = integrationPayload(original, definition('jushuitan'), draft);
    expect(payload.publicConfig.paths).toEqual({ sku: '/custom/sku', unknown: '/leave/me', orderUpload: '/custom/order' });
    expect(payload.publicConfig.extra).toEqual({ x: 3 }); expect(original.publicConfig?.paths).toEqual({ sku: '/custom/sku', unknown: '/leave/me' });
  });
  it('does not override an inherited boolean or null default without a user change', () => {
    for (const publicConfig of [{}, { forcePathStyle: null }, { forcePathStyle: true }]) {
      const original = row('object_storage', { publicConfig }); const draft = draftFor(original, definition('object_storage'));
      expect(integrationPayload(original, definition('object_storage'), draft).publicConfig).toEqual(publicConfig);
    }
  });
  it('saves an explicitly changed boolean and preserves unrelated values', () => {
    const original = row('object_storage', { publicConfig: { forcePathStyle: true, keep: 9 } }); const draft = draftFor(original, definition('object_storage'));
    draft.values.forcePathStyle = 'false';
    expect(integrationPayload(original, definition('object_storage'), draft).publicConfig).toEqual({ forcePathStyle: false, keep: 9 });
  });
  it('requires all required credentials for an explicit replacement', () => {
    const original = row('wecom', { hasSecret: true }); const draft = draftFor(original, definition('wecom')); draft.replaceSecrets = true; draft.values.corpId = 'synthetic-corp';
    const errors = validateIntegrationDraft(original, definition('wecom'), draft);
    expect(errors.agentId).toBeTruthy(); expect(errors.secret).toBeTruthy();
    expect(() => integrationPayload(original, definition('wecom'), draft)).toThrow();
  });
  it('allows replacing complete credentials and keeping enablement in one save', () => {
    const original = row('ai', { state: 'CONFIGURED', hasSecret: true, publicConfig: { provider: 'openai_compatible', baseUrl: 'https://example.invalid/v1', model: 'qwen3.8-flash' } });
    const draft = draftFor(original, definition('ai')); draft.replaceSecrets = true; draft.values.apiKey = 'synthetic-not-a-real-token';
    expect(validateIntegrationDraft(original, definition('ai'), draft)).toEqual({});
    expect(integrationPayload(original, definition('ai'), draft)).toEqual({ state: 'CONFIGURED', publicConfig: original.publicConfig, secrets: { apiKey: 'synthetic-not-a-real-token' } });
  });
  it('preserves the separate running mini-app identity replacement guard', () => {
    const original = row('wechat_mini', { state: 'CONFIGURED', hasSecret: true }); const draft = draftFor(original, definition('wechat_mini'));
    draft.state = 'DISABLED'; draft.replaceSecrets = true;
    expect(validateIntegrationDraft(original, definition('wechat_mini'), draft)._form).toContain('先暂停');
  });
  it('writes only intentionally supplied credential values and retains non-secret settings', () => {
    const original = row('sms', { publicConfig: { keep: true } }); const draft = draftFor(original, definition('sms'));
    draft.replaceSecrets = true; draft.values.webhookToken = '  synthetic-not-a-real-token  '; draft.values.provider = 'webhook';
    const payload = integrationPayload(original, definition('sms'), draft);
    expect(payload.secrets).toEqual({ webhookToken: 'synthetic-not-a-real-token' }); expect(payload.state).toBe('UNCONFIGURED');
    expect(payload.publicConfig).toEqual({ keep: true, provider: 'webhook' }); expect(payload.publicConfig).not.toHaveProperty('webhookToken');
  });
  it('offers Aliyun direct SMS fields and encrypts both AccessKey values', () => {
    const original = row('sms'); const draft = draftFor(original, definition('sms'));
    expect(draft.values.provider).toBe('aliyun');
    expect(applicableIntegrationFields(definition('sms'), draft).map(field => field.key)).toEqual([
      'provider', 'accessKeyId', 'accessKeySecret', 'signName', 'templateCode',
    ]);
    draft.replaceSecrets = true; draft.state = 'CONFIGURED';
    Object.assign(draft.values, {
      accessKeyId: 'synthetic-access-key-id', accessKeySecret: 'synthetic-access-key-secret',
      signName: '合成签名', templateCode: 'SMS_123456789',
    });
    const payload = integrationPayload(original, definition('sms'), draft);
    expect(payload.publicConfig).toEqual({ provider: 'aliyun', signName: '合成签名', templateCode: 'SMS_123456789' });
    expect(payload.secrets).toEqual({ accessKeyId: 'synthetic-access-key-id', accessKeySecret: 'synthetic-access-key-secret' });
    expect(JSON.stringify(payload.publicConfig)).not.toContain('synthetic-access-key');
  });
  it('keeps email OTP delivery disabled until its webhook has passed delivery acceptance', () => {
    const original = row('email_otp');
    const draft = draftFor(original, definition('email_otp'));
    expect(draft.values.provider).toBe('webhook');
    expect(draft.values.deliveryVerified).toBe('inherit');
    draft.replaceSecrets = true;
    draft.state = 'CONFIGURED';
    Object.assign(draft.values, {
      webhookUrl: 'https://mail.example.invalid/otp',
      webhookToken: 'synthetic-email-token',
      deliveryVerified: 'true',
    });
    const payload = integrationPayload(original, definition('email_otp'), draft);
    expect(payload.publicConfig).toEqual({ provider: 'webhook', webhookUrl: 'https://mail.example.invalid/otp', deliveryVerified: true });
    expect(payload.secrets).toEqual({ webhookToken: 'synthetic-email-token' });
  });
  it('requires a complete credential replacement when switching SMS providers', () => {
    const original = row('sms', { state: 'DISABLED', hasSecret: true, publicConfig: { provider: 'webhook', webhookUrl: 'https://example.invalid/send' } });
    const draft = draftFor(original, definition('sms')); draft.values.provider = 'aliyun';
    expect(validateIntegrationDraft(original, definition('sms'), draft)._form).toContain('替换整组凭证');
    draft.replaceSecrets = true;
    Object.assign(draft.values, { accessKeyId: 'synthetic-id', accessKeySecret: 'synthetic-secret', signName: '合成签名', templateCode: 'SMS_123456789' });
    const payload = integrationPayload(original, definition('sms'), draft);
    expect(payload.publicConfig).toEqual({ provider: 'aliyun', signName: '合成签名', templateCode: 'SMS_123456789' });
    expect(payload.publicConfig).not.toHaveProperty('webhookUrl');
    expect(payload.secrets).not.toHaveProperty('webhookToken');
  });
  it('rejects a malformed Aliyun template identifier', () => {
    const original = row('sms'); const draft = draftFor(original, definition('sms'));
    draft.replaceSecrets = true; draft.values.templateCode = '123456789';
    expect(validateIntegrationDraft(original, definition('sms'), draft).templateCode).toContain('SMS_');
  });
  it('does not submit abandoned replacement inputs when replacement is unchecked', () => {
    const original = row(); const draft = draftFor(original, definition('sms')); draft.values.webhookToken = 'discarded-synthetic-value';
    expect(integrationPayload(original, definition('sms'), draft)).not.toHaveProperty('secrets');
  });
  it('blocks accidental enablement without any saved or replacement credentials', () => {
    const original = row(); const draft = draftFor(original, definition('sms')); draft.state = 'CONFIGURED'; draft.values.webhookUrl = 'https://example.com/sms';
    expect(validateIntegrationDraft(original, definition('sms'), draft)._form).toContain('尚未保存凭证');
  });
  it('requires public connection details before newly enabling', () => {
    const original = row('ai', { hasSecret: true }); const draft = draftFor(original, definition('ai')); draft.state = 'CONFIGURED';
    const errors = validateIntegrationDraft(original, definition('ai'), draft); expect(errors.baseUrl).toBeTruthy(); expect(errors.model).toBeTruthy();
  });
  it('requires the AI provider model ID instead of a brand display name', () => {
    const original = row('ai', { hasSecret: true }); const draft = draftFor(original, definition('ai')); draft.state = 'CONFIGURED';
    draft.values.provider = 'openai_compatible'; draft.values.baseUrl = 'https://ai.example.invalid/v1'; draft.values.model = '智谱';
    expect(validateIntegrationDraft(original, definition('ai'), draft).model).toContain('模型 ID');
    draft.values.model = 'glm-5.3-flash';
    expect(validateIntegrationDraft(original, definition('ai'), draft).model).toBeUndefined();
  });
  it('offers no fake/mock provider choice and keeps nonfunctional commerce controls read-only', () => {
    expect(integrationDefinitions.flatMap(d => d.fields.flatMap(f => f.options ?? [])).some(o => ['mock', 'disabled'].includes(o.value))).toBe(false);
    expect(definition('commerce').readOnly).toBe(true); expect(definition('apple_iap').deployment).toBe(true); expect(definition('apple_iap').fields).toEqual([]);
    expect(() => integrationPayload(row('commerce'), definition('commerce'), draftFor(row('commerce'), definition('commerce')))).toThrow();
  });
  it('does not permit an unsupported saved provider to be silently enabled', () => {
    const original = row('sms', { publicConfig: { provider: 'mock' } }); const draft = draftFor(original, definition('sms'));
    draft.state = 'CONFIGURED';
    expect(validateIntegrationDraft(original, definition('sms'), draft).provider).toBeTruthy();
  });
  it('can explicitly pause an environment-configured service without filling or changing its public fields', () => {
    for (const key of ['sms', 'ai', 'object_storage']) {
      const original = row(key, { state: 'CONFIGURED', publicConfig: {} }); const draft = draftFor(original, definition(key)); draft.state = 'DISABLED';
      expect(validateIntegrationDraft(original, definition(key), draft)).toEqual({});
      expect(integrationPayload(original, definition(key), draft)).toEqual({ state: 'DISABLED', publicConfig: {} });
    }
  });
  it('preserves a legacy environment-selected webhook while only pausing SMS', () => {
    const original = row('sms', { state: 'CONFIGURED', publicConfig: { webhookUrl: 'https://example.invalid/send' } });
    const draft = draftFor(original, definition('sms')); draft.state = 'DISABLED';
    expect(validateIntegrationDraft(original, definition('sms'), draft)).toEqual({});
    expect(integrationPayload(original, definition('sms'), draft)).toEqual({
      state: 'DISABLED', publicConfig: { webhookUrl: 'https://example.invalid/send' },
    });
  });
  it('represents inherited booleans and old string booleans without losing explicit false', () => {
    for (const value of [undefined, null, true, 'true', '1', 'yes']) {
      const original = row('object_storage', { publicConfig: value === undefined ? {} : { forcePathStyle: value } }); const draft = draftFor(original, definition('object_storage'));
      expect(draft.values.forcePathStyle).toBe(value == null ? 'inherit' : 'true'); draft.values.forcePathStyle = 'false';
      expect(integrationPayload(original, definition('object_storage'), draft).publicConfig.forcePathStyle).toBe(false);
    }
    const original = row('object_storage', { publicConfig: { forcePathStyle: true } }); const draft = draftFor(original, definition('object_storage')); draft.values.forcePathStyle = 'inherit';
    expect(integrationPayload(original, definition('object_storage'), draft).publicConfig.forcePathStyle).toBe(null);
  });
  it('preserves multiline PEM content for replacement', () => {
    const original = row('alipay'); const draft = draftFor(original, definition('alipay')); draft.replaceSecrets = true;
    draft.values.appId = 'synthetic-app'; draft.values.privateKeyPem = syntheticPrivatePem; draft.values.publicKeyPem = syntheticPublicPem;
    const payload = integrationPayload(original, definition('alipay'), draft); expect(payload.secrets?.privateKeyPem).toBe(draft.values.privateKeyPem); expect(payload.secrets?.publicKeyPem).toBe(draft.values.publicKeyPem);
  });
  it.each(['alipay', 'alipay_app'])('accepts copied key bodies for %s and sends canonical PEM only in secrets', (key) => {
    const original = row(key, { hasSecret: true, publicConfig: { retained: 'keep' } });
    const draft = draftFor(original, definition(key)); draft.replaceSecrets = true;
    draft.values.appId = '2026000000000000';
    draft.values.privateKeyPem = keyBody(syntheticPrivatePem).match(/.{1,70}/g)!.join(' \r\n');
    draft.values.publicKeyPem = keyBody(syntheticPublicPem);
    expect(validateIntegrationDraft(original, definition(key), draft)).toEqual({});
    const payload = integrationPayload(original, definition(key), draft);
    expect(payload.secrets).toEqual({ appId: draft.values.appId, privateKeyPem: syntheticPrivatePem, publicKeyPem: syntheticPublicPem });
    expect(payload.publicConfig).toEqual({ retained: 'keep' });
    expect(draft.values.publicKeyPem).toBe(keyBody(syntheticPublicPem));
    draft.values.privateKeyPem = keyBody(syntheticPublicPem);
    draft.values.publicKeyPem = keyBody(syntheticPrivatePem);
    const errors = validateIntegrationDraft(original, definition(key), draft);
    expect(errors.privateKeyPem).toBeTruthy(); expect(errors.publicKeyPem).toBeTruthy();
    expect(JSON.stringify(errors)).not.toContain(keyBody(syntheticPrivatePem));
    expect(() => integrationPayload(original, definition(key), draft)).toThrow();
  });
  it('rejects URL credentials and insecure remote URLs while allowing local loopback', () => {
    const original = row(); const draft = draftFor(original, definition('sms')); draft.values.provider = 'webhook';
    for (const value of ['http://example.com/sms', 'https://user:secret@example.com', 'https://example.com/#token', 'javascript:alert(1)']) { draft.values.webhookUrl = value; expect(validateIntegrationDraft(original, definition('sms'), draft).webhookUrl).toBeTruthy(); }
    draft.values.webhookUrl = 'http://127.0.0.1:8081/local'; expect(validateIntegrationDraft(original, definition('sms'), draft).webhookUrl).toBeUndefined();
  });
  it('rejects query-bearing official redirects and invalid redirect domains', () => {
    let original = row('wechat_official'), draft = draftFor(original, definition('wechat_official')); draft.values.redirectUri = 'https://example.com/callback?x=1';
    expect(validateIntegrationDraft(original, definition('wechat_official'), draft).redirectUri).toBeTruthy();
    original = row('wecom'); draft = draftFor(original, definition('wecom')); draft.values.allowedRedirectHosts = 'https://example.com/page';
    expect(validateIntegrationDraft(original, definition('wecom'), draft).allowedRedirectHosts).toBeTruthy();
    draft.values.allowedRedirectHosts = 'shop.example.com\nlocalhost:5174'; expect(integrationPayload(original, definition('wecom'), draft).publicConfig.allowedRedirectHosts).toEqual(['shop.example.com', 'localhost:5174']);
  });
  it('requires a WeChat payment channel and checks key length without echoing credentials', () => {
    const original = row('wechat_pay'), draft = draftFor(original, definition('wechat_pay')); draft.replaceSecrets = true; draft.values.apiV3Key = 'synthetic-short';
    const errors = validateIntegrationDraft(original, definition('wechat_pay'), draft); expect(errors.appIdOfficial).toBeTruthy(); expect(errors.apiV3Key).toContain('32'); expect(JSON.stringify(errors)).not.toContain('synthetic-short');
    for (const key of ['appIdMini', 'appIdOfficial', 'appSecretMini']) expect(definition('wechat_pay').fields.find(f => f.key === key)?.secret).toBe(true);
    expect(definition('wechat_pay').fields.find(f => f.key === 'appIdApp')?.advanced).toBe(true);
    expect(definition('wechat_pay_app').fields.find(f => f.key === 'appIdApp')?.secret).toBe(true);
    expect(definition('alipay_app').note).toContain('不回退');
  });
  it('accepts an Alipay App ID without applying the WeChat wx-prefix rule', () => {
    const original = row('alipay_app');
    const draft = draftFor(original, definition('alipay_app'));
    draft.replaceSecrets = true;
    draft.values.appId = '2026000000000000';
    expect(validateIntegrationDraft(original, definition('alipay_app'), draft).appId).toBeUndefined();

    const wechat = row('wechat_pay_app');
    const wechatDraft = draftFor(wechat, definition('wechat_pay_app'));
    wechatDraft.replaceSecrets = true;
    wechatDraft.values.appIdApp = '2026000000000000';
    expect(validateIntegrationDraft(wechat, definition('wechat_pay_app'), wechatDraft).appIdApp).toContain('wx');
  });
  it('does not accept public/private PEM fields interchanged', () => {
    const original = row('alipay'), draft = draftFor(original, definition('alipay')); draft.replaceSecrets = true;
    draft.values.privateKeyPem = '-----BEGIN PUBLIC KEY-----\nsynthetic\n-----END PUBLIC KEY-----';
    draft.values.publicKeyPem = '-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----';
    const errors = validateIntegrationDraft(original, definition('alipay'), draft); expect(errors.privateKeyPem).toBeTruthy(); expect(errors.publicKeyPem).toBeTruthy();
  });
  it('preserves integration-only authorization and readonly inspection', () => {
    for (const role of ['SUPER_ADMIN', 'INTEGRATION_ADMIN']) expect(canAdminResource(role, 'integrations', 'write')).toBe(true);
    for (const role of ['READ_ONLY', 'APP_OPERATIONS', 'COMMERCE_OPERATIONS', 'FINANCE']) expect(canAdminResource(role, 'integrations', 'write')).toBe(false);
    expect(canAdminResource('READ_ONLY', 'integrations', 'read')).toBe(true);
  });
});

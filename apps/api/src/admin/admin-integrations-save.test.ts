import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminService } from "./admin.service";
import {
  IntegrationSecretsService,
  decryptIntegrationSecrets,
  encryptIntegrationSecrets,
} from "../common/integration-secrets.service";

const masterKey = Buffer.alloc(32, 9);
function harness(integrationKey = "ai") {
  vi.stubEnv("INTEGRATION_MASTER_KEY", masterKey.toString("hex"));
  let stored = {
    config: {
      key: integrationKey,
      state: "CONFIGURED",
      publicConfig: { model: "old-model" },
    },
    secret: {
      integrationKey,
      ...encryptIntegrationSecrets(
        integrationKey,
        { apiKey: "synthetic-old-key" },
        masterKey,
      ),
    },
  };
  const before = structuredClone(stored);
  const secretWrite = vi.fn();
  const db = {
    $transaction: vi.fn(async (run: (tx: any) => Promise<unknown>) => {
      const pending = structuredClone(stored);
      const result = await run({
        integrationConfig: {
          upsert: async ({ update }: any) =>
            (pending.config = { key: integrationKey, ...update }),
        },
        integrationSecret: {
          upsert: async ({ create }: any) => {
            secretWrite();
            pending.secret = create;
          },
          findUnique: async () => pending.secret,
          deleteMany: async () => {
            pending.secret = null as any;
          },
        },
      });
      stored = pending;
      return result;
    }),
  };
  const secrets = new IntegrationSecretsService(db as any);
  return {
    service: new AdminService(db as any, secrets),
    db,
    secretWrite,
    before,
    read: () => stored,
  };
}
afterEach(() => vi.unstubAllEnvs());
describe("atomic integration configuration save", () => {
  it("stores credentials, public fields and enabled state in one transaction without returning a credential", async () => {
    const h = harness();
    const result = await h.service.updateIntegration("ai", {
      state: "CONFIGURED",
      publicConfig: { model: "qwen3.8-flash" },
      secrets: { apiKey: "synthetic-new-key" },
    });
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    expect(h.read().config).toMatchObject({
      state: "CONFIGURED",
      publicConfig: { model: "qwen3.8-flash" },
      lastCheckedAt: null,
      lastError: null,
    });
    expect(decryptIntegrationSecrets("ai", h.read().secret, masterKey)).toEqual(
      { apiKey: "synthetic-new-key" },
    );
    expect(result).toMatchObject({
      hasSecret: true,
      verificationStatus: "PENDING",
    });
    expect(JSON.stringify(result)).not.toMatch(
      /synthetic-new-key|ciphertext|authTag/,
    );
  });
  it("keeps the original credential untouched when only public parameters are edited", async () => {
    const h = harness();
    await h.service.updateIntegration("ai", {
      state: "DISABLED",
      publicConfig: { model: "qwen3.8-flash" },
    });
    expect(h.secretWrite).not.toHaveBeenCalled();
    expect(h.read().secret).toEqual(h.before.secret);
    expect(h.read().config.state).toBe("DISABLED");
  });
  it("does not commit public changes or enablement when the credential write fails", async () => {
    const h = harness();
    h.secretWrite.mockImplementationOnce(() => {
      throw new Error("synthetic persistence failure");
    });
    await expect(
      h.service.updateIntegration("ai", {
        state: "CONFIGURED",
        publicConfig: { model: "qwen3.8-flash" },
        secrets: { apiKey: "synthetic-new-key" },
      }),
    ).rejects.toThrow("synthetic persistence failure");
    expect(h.read()).toEqual(h.before);
  });
  it("rejects invalid credentials before opening a transaction", async () => {
    const h = harness();
    await expect(
      h.service.updateIntegration("ai", {
        state: "CONFIGURED",
        publicConfig: { model: "changed" },
        secrets: {},
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.read()).toEqual(h.before);
  });
  it("fails without changing configuration when credential encryption is unavailable", async () => {
    const h = harness();
    vi.stubEnv("INTEGRATION_MASTER_KEY", "");
    await expect(
      h.service.updateIntegration("ai", {
        state: "CONFIGURED",
        secrets: { apiKey: "synthetic-new-key" },
      }),
    ).rejects.toMatchObject({ status: 503 });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.read()).toEqual(h.before);
  });
});


describe('Alipay credential formatting before atomic save', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim();
  const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString().trim();
  const body = (pem: string) => pem.replace(/-----[^\n]+-----/g, '').replace(/\s/g, '');
  it.each(['alipay', 'alipay_app'])('normalizes raw %s keys and encrypts without echoing plaintext', async (integrationKey) => {
    const h = harness(integrationKey);
    const result = await h.service.updateIntegration(integrationKey, {
      state: 'CONFIGURED', publicConfig: { acceptNewPayments: true },
      secrets: { appId: '2026000000000000', privateKeyPem: body(privatePem), publicKeyPem: body(publicPem) },
    });
    const stored = decryptIntegrationSecrets(integrationKey, h.read().secret, masterKey);
    expect(stored).toEqual({ appId: '2026000000000000', privateKeyPem: privatePem, publicKeyPem: publicPem });
    expect(createPrivateKey(String(stored.privateKeyPem)).asymmetricKeyType).toBe('rsa');
    expect(createPublicKey(String(stored.publicKeyPem)).asymmetricKeyType).toBe('rsa');
    const signature = sign('RSA-SHA256', Buffer.from('synthetic-payment'), String(stored.privateKeyPem));
    expect(verify('RSA-SHA256', Buffer.from('synthetic-payment'), String(stored.publicKeyPem), signature)).toBe(true);
    expect(result).toMatchObject({ key: integrationKey, hasSecret: true, verificationStatus: 'PENDING' });
    expect(JSON.stringify(result)).not.toContain(body(privatePem));
    expect(JSON.stringify(h.read().secret)).not.toContain(body(privatePem));
  });
  it.each([
    { privateKeyPem: body(publicPem), publicKeyPem: body(privatePem) },
    { privateKeyPem: body(privatePem).slice(0, -8), publicKeyPem: body(publicPem) },
    { privateKeyPem: 123, publicKeyPem: body(publicPem) },
  ])('rejects invalid/misplaced material before writing configuration (%#)', async (secrets) => {
    const h = harness('alipay_app');
    await expect(h.service.updateIntegration('alipay_app', { state: 'CONFIGURED', publicConfig: { changed: true }, secrets })).rejects.toMatchObject({ status: 400 });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.read()).toEqual(h.before);
  });
  it('keeps stored credentials byte-for-byte when only pausing the channel', async () => {
    const h = harness('alipay_app');
    await h.service.updateIntegration('alipay_app', { state: 'DISABLED', publicConfig: {} });
    expect(h.secretWrite).not.toHaveBeenCalled(); expect(h.read().secret).toEqual(h.before.secret);
  });
});

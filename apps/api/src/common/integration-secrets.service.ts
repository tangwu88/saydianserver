import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import { normalizeAlipayKey } from "@saydian/app-contracts";
import { PrismaService } from "./prisma.service";
import { safeObject } from "./crypto";

type EncryptedSecret = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

@Injectable()
export class IntegrationSecretsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Add the mini AppID without replacing merchant credentials or environment fallbacks. */
  async supplementWechatPayMiniAppId(appId: string): Promise<void> {
    const integrationKey = 'wechat_pay';
    const row = await this.prisma.integrationSecret.findUnique({ where: { integrationKey } });
    let stored: Record<string, unknown> = {};
    if (row) {
      try { stored = decryptIntegrationSecrets(integrationKey, row, integrationMasterKey()); }
      catch { throw new ServiceUnavailableException('原支付资料暂时无法读取，未修改任何资料'); }
    }
    const existing = String(stored.appIdMini ?? process.env.WECHAT_PAY_APP_ID_MINI ?? '').trim();
    if (existing && existing !== appId) throw new ConflictException({ errorKey: 'wechat_pay_mini_supplement_conflict', message: '已存在其他小程序支付 AppID，不能通过补填入口替换' });
    if (existing === appId) return;
    const encrypted = encryptIntegrationSecrets(integrationKey, { ...stored, appIdMini: appId }, integrationMasterKey());
    if (row) {
      const updated = await this.prisma.integrationSecret.updateMany({
        where: { integrationKey, ciphertext: row.ciphertext, iv: row.iv, authTag: row.authTag, keyVersion: row.keyVersion },
        data: encrypted,
      });
      if (updated.count !== 1) throw new ConflictException({ errorKey: 'wechat_pay_mini_supplement_conflict', message: '支付资料已被其他操作更新，请刷新后重试' });
    } else {
      try { await this.prisma.integrationSecret.create({ data: { integrationKey, ...encrypted } }); }
      catch (error) {
        if ((error as { code?: string })?.code === 'P2002') throw new ConflictException({ errorKey: 'wechat_pay_mini_supplement_conflict', message: '支付资料已被其他操作更新，请刷新后重试' });
        throw error;
      }
    }
  }

  /** Validate and encrypt before a caller starts its configuration transaction. */
  prepare(integrationKey: string, value: unknown): EncryptedSecret {
    const secrets = { ...safeObject(value) };
    if (!Object.keys(secrets).length) {
      throw new BadRequestException("请填写至少一项密钥配置");
    }
    const serialized = JSON.stringify(secrets);
    if (Buffer.byteLength(serialized) > 64 * 1024) {
      throw new BadRequestException("密钥配置内容过大");
    }
    if (integrationKey === "alipay" || integrationKey === "alipay_app") {
      for (const [field, kind] of [["privateKeyPem", "private"], ["publicKeyPem", "public"]] as const) {
        if (secrets[field] === undefined) continue;
        const label = kind === "private" ? "应用私钥" : "支付宝公钥";
        try {
          if (typeof secrets[field] !== "string") throw new Error();
          const pem = normalizeAlipayKey(secrets[field], kind);
          const key = kind === "private" ? createPrivateKey(pem) : createPublicKey(pem);
          if (key.asymmetricKeyType !== "rsa") throw new Error();
          secrets[field] = pem;
        } catch {
          throw new BadRequestException(`${label}格式不正确，请粘贴对应的完整 RSA 密钥或 Base64 正文，不能混用私钥和公钥。`);
        }
      }
    }
    return encryptIntegrationSecrets(
      integrationKey,
      secrets,
      integrationMasterKey(),
    );
  }

  async save(integrationKey: string, value: unknown): Promise<void> {
    const encrypted = this.prepare(integrationKey, value);
    await this.prisma.integrationSecret.upsert({
      where: { integrationKey },
      create: { integrationKey, ...encrypted },
      update: encrypted,
    });
  }

  async read(integrationKey: string): Promise<Record<string, unknown>> {
    const row = await this.prisma.integrationSecret.findUnique({
      where: { integrationKey },
    });
    if (!row) return {};
    try {
      return decryptIntegrationSecrets(integrationKey, row, integrationMasterKey());
    } catch {
      throw new ServiceUnavailableException("集成密钥暂时无法读取，请联系管理员");
    }
  }

  async resolve(
    integrationKey: string,
    environmentMap: Record<string, string>,
  ): Promise<Record<string, string>> {
    if (process.env.H5_DEMO_ENABLED === "true") {
      throw new ServiceUnavailableException("独立演示环境禁止调用真实第三方渠道");
    }
    const stored = await this.read(integrationKey);
    const resolved: Record<string, string> = {};
    for (const [key, environmentName] of Object.entries(environmentMap)) {
      const value = String(
        stored[key] ?? process.env[environmentName] ?? "",
      )
        .replace(/\\n/g, "\n")
        .trim();
      if (value) resolved[key] = value;
    }
    return resolved;
  }

  async remove(integrationKey: string): Promise<void> {
    await this.prisma.integrationSecret.deleteMany({ where: { integrationKey } });
  }
}

export function encryptIntegrationSecrets(
  integrationKey: string,
  value: Record<string, unknown>,
  key: Buffer,
): EncryptedSecret {
  const iv = randomBytes(12);
  const keyVersion = 1;
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`saydian-integration:${integrationKey}:v${keyVersion}`));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion,
  };
}

export function decryptIntegrationSecrets(
  integrationKey: string,
  value: EncryptedSecret,
  key: Buffer,
): Record<string, unknown> {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(value.iv, "base64"),
  );
  decipher.setAAD(
    Buffer.from(`saydian-integration:${integrationKey}:v${value.keyVersion}`),
  );
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return safeObject(JSON.parse(plaintext));
}

function integrationMasterKey(): Buffer {
  const input = process.env.INTEGRATION_MASTER_KEY?.trim() ?? "";
  const key = /^[0-9a-f]{64}$/i.test(input)
    ? Buffer.from(input, "hex")
    : Buffer.from(input, "base64");
  if (key.length !== 32) {
    throw new ServiceUnavailableException("集成密钥存储尚未配置");
  }
  return key;
}

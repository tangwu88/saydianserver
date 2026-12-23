import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { IntegrationState, Prisma, UserStatus } from "@prisma/client";
import { wechatMiniExchangeError } from './wechat-mini-error';
import { compare, hash } from "bcryptjs";
import { randomInt, randomUUID } from "node:crypto";
import { sign } from "jsonwebtoken";
import type {
  MemberProfileContract,
  SessionContract,
} from "@saydian/app-contracts";
import { PrismaService } from "../common/prisma.service";
import { env, envBoolean } from "../common/environment";
import {
  maskMobile,
  normalizedMobile,
  randomToken,
  secureEqual,
  sha256,
} from "../common/crypto";
import { SmsAdapterService } from "./sms-adapter.service";
import { IntegrationSecretsService } from "../common/integration-secrets.service";
import { markIntegrationVerified } from "../common/integration-health";
import {
  WechatAppAuthService,
  type WechatAppIdentity,
} from "./wechat-app-auth.service";
import { authAudience, authIssuer } from "../common/deployment-realm";
import {
  globalError,
  globalLocale,
  maskedIdentifier,
  normalizedEmail,
} from "./global-identity";
import {
  GLOBAL_WECHAT_CALLBACK_PATH,
  H5_PHONE_TEST_SESSION_PREFIX,
  isH5PhoneTestSession,
  requireGlobalWechatPhoneTest,
} from "./global-wechat-policy";
import { isOwnPromoter } from "../common/member-promoter-identity";
import { wechatMiniConfiguration } from "../common/wechat-mini-config";
import { globalLegalBundle, type GlobalLegalProduct } from "./global-legal";
import { businessWritesPaused, shouldPauseWorkers } from "@saydian/app-contracts";
import { usMigrationStatus } from "./us-migration-status";

const accessLifetimeSeconds = 15 * 60;
const dayMs = 24 * 60 * 60 * 1000;
const defaultSessionDays = 30;
const chinaWearableAppSessionDays = 365;

interface MemberSessionOptions {
  sessionId?: string;
  product?: GlobalLegalProduct | undefined;
}

export interface RegisterInput {
  mobile: string;
  password: string;
  nickname?: string;
  consentVersion: string;
  consentSource: string;
}
type WechatMiniLoginInput = { code: string; consentVersion: string; consentSource: string; referralCode?: string; locale?: unknown; consentAccepted?: boolean };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsAdapterService,
    private readonly integrationSecrets: IntegrationSecretsService,
    private readonly wechatApp: WechatAppAuthService,
  ) {}

  async migrationStatus(userId: string) {
    if (process.env.DEPLOYMENT_SITE !== "us") return { completed: false };
    const setting = await this.prisma.appSetting.findUnique({ where: { key: `global_us_migration:${userId}` } });
    return usMigrationStatus(userId, setting && !setting.public ? setting.value : null);
  }

  async register(
    input: RegisterInput,
    mobileVerified = false,
  ): Promise<SessionContract> {
    if (!mobileVerified)
      throw new BadRequestException("请使用手机验证码完成注册");
    const mobile = normalizedMobile(input.mobile);
    this.assertPassword(input.password);
    if (!mobile) throw new BadRequestException("手机号格式不正确");
    if (!input.consentVersion.trim()) {
      throw new BadRequestException("请先阅读并同意用户协议与隐私政策");
    }
    const existing = await this.prisma.user.findUnique({ where: { mobile } });
    if (existing) {
      throw new ConflictException("该手机号已注册，请直接登录");
    }
    const passwordHash = await hash(input.password, 12);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          mobile,
          passwordHash,
          mobileVerifiedAt: new Date(),
          nickname: input.nickname?.trim() || `用户${mobile.slice(-4)}`,
        },
      });
      for (const documentType of ["user_agreement", "privacy_policy"]) {
        await tx.consentRecord.upsert({
          where: {
            userId_documentType_version: {
              userId: created.id,
              documentType,
              version: input.consentVersion,
            },
          },
          create: {
            userId: created.id,
            documentType,
            version: input.consentVersion,
            source: input.consentSource,
          },
          update: { withdrawnAt: null, source: input.consentSource },
        });
      }
      return created;
    });
    return this.issueSession(user.id);
  }

  private async passwordUser(mobileInput: string, password: string) {
    const mobile = normalizedMobile(mobileInput);
    const email = normalizedEmail(mobileInput);
    if ((!mobile && !email) || !password)
      throw new UnauthorizedException("账号或密码错误");
    const user = await this.prisma.user.findUnique({
      where: email ? { email } : { mobile },
    });
    if (
      !user?.passwordHash ||
      user.status !== UserStatus.ACTIVE ||
      !(await compare(password, user.passwordHash))
    ) {
      throw new UnauthorizedException("账号或密码错误");
    }
    if (!user.passwordHash.startsWith("$2b$12$")) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hash(password, 12) },
      });
    }
    return user;
  }

  async authenticatePassword(mobileInput: string, password: string) {
    const user = await this.passwordUser(mobileInput, password);
    return { id: user.id };
  }

  async login(mobileInput: string, password: string): Promise<SessionContract> {
    const { id } = await this.authenticatePassword(mobileInput, password);
    return this.issueSession(id);
  }

  async refresh(
    refreshToken: string,
    requireVerifiedMall = false,
  ): Promise<SessionContract> {
    const normalized = refreshToken.trim();
    if (!normalized) throw new UnauthorizedException("登录已失效，请重新登录");
    const tokenHash = this.refreshHash(normalized);
    const session = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });
    if (session && isH5PhoneTestSession(session.accessJti)) {
      if (!requireVerifiedMall)
        throw globalError(
          401,
          "phone_test_scope",
          "This temporary session is only valid in the H5 account.",
        );
      const appId = await this.phoneTestAppId();
      if (
        session.revokedAt ||
        session.expiresAt <= new Date() ||
        session.user.status !== UserStatus.ACTIVE ||
        !(await this.prisma.wechatOfficialIdentity.findUnique({
          where: { userId_appId: { userId: session.userId, appId } },
        }))
      )
        throw new UnauthorizedException("登录已失效，请重新登录");
      const replacement = randomToken(),
        accessJti = H5_PHONE_TEST_SESSION_PREFIX + randomUUID();
      const rotated = await this.prisma.userSession.updateMany({
        where: {
          id: session.id,
          accessJti: session.accessJti,
          refreshTokenHash: tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: {
            status: UserStatus.ACTIVE,
            wechatOfficialIdentities: { some: { appId } },
          },
        },
        data: {
          accessJti,
          refreshTokenHash: this.refreshHash(replacement),
          lastUsedAt: new Date(),
        },
      });
      if (rotated.count !== 1)
        throw new UnauthorizedException("登录已失效，请重新登录");
      return this.sessionContract(
        session.userId,
        session.id,
        accessJti,
        replacement,
      );
    }
    const verifiedMallRequired = requireVerifiedMall;
    if (verifiedMallRequired && session && !session.user.mobileVerifiedAt) {
      throw globalError(
        403,
        "account_verification_required",
        "Verify your email address or international phone before using the H5 account.",
      );
    }
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== UserStatus.ACTIVE
    ) {
      throw new UnauthorizedException("登录已失效，请重新登录");
    }
    const replacement = randomToken();
    const accessJti = randomUUID();
    const rotated = await this.prisma.userSession.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: {
          status: UserStatus.ACTIVE,
          ...(verifiedMallRequired ? { mobileVerifiedAt: { not: null } } : {}),
        },
      },
      data: {
        accessJti,
        refreshTokenHash: this.refreshHash(replacement),
        lastUsedAt: new Date(),
      },
    });
    if (rotated.count !== 1) {
      throw new UnauthorizedException("登录已失效，请重新登录");
    }
    return this.sessionContract(
      session.user.id,
      session.id,
      accessJti,
      replacement,
    );
  }

  async refreshForMall(refreshToken: string) {
    const session = await this.refresh(refreshToken, true);
    const result = this.mallSession(session);
    return (session as SessionContract & { phoneTestMode?: boolean })
      .phoneTestMode
      ? {
          ...result,
          user: {
            ...result.user,
            phoneTestMode: true,
            phoneVerified: false,
            phoneVerificationStatus: "pending",
          },
        }
      : result;
  }

  async phoneTestAppId() {
    requireGlobalWechatPhoneTest();
    const config = await this.prisma.integrationConfig.findUnique({
      where: { key: "wechat_official" },
    });
    const secret = await this.integrationSecrets.resolve("wechat_official", {
      appId: "WECHAT_OFFICIAL_APP_ID",
      appSecret: "WECHAT_OFFICIAL_APP_SECRET",
    });
    const publicConfig = safeJsonObject(config?.publicConfig),
      appId = (secret.appId ?? String(publicConfig.appId ?? "")).trim();
    try {
      const callback = new URL(
        String(
          publicConfig.redirectUri ?? env("WECHAT_OFFICIAL_REDIRECT_URI", ""),
        ),
      );
      if (
        config?.state !== IntegrationState.CONFIGURED ||
        !/^wx[A-Za-z0-9]{8,64}$/.test(appId) ||
        (secret.appSecret ?? "").length < 16 ||
        callback.origin !==
          new URL(env("COMMERCE_STOREFRONT_URL", "")).origin ||
        callback.protocol !== "https:" ||
        callback.pathname !== GLOBAL_WECHAT_CALLBACK_PATH ||
        callback.username ||
        callback.password ||
        callback.hash ||
        callback.search
      )
        throw new Error("configuration");
    } catch {
      throw globalError(
        503,
        "wechat_h5_unavailable",
        "WeChat official-account sign-in is unavailable.",
      );
    }
    return appId;
  }

  async issuePhoneTestMallSession(userId: string) {
    const appId = await this.phoneTestAppId();
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (
      user.status !== UserStatus.ACTIVE ||
      !(await this.prisma.wechatOfficialIdentity.findUnique({
        where: { userId_appId: { userId, appId } },
      }))
    )
      throw new UnauthorizedException("登录已失效，请重新登录");
    const id = randomUUID(),
      accessJti = H5_PHONE_TEST_SESSION_PREFIX + randomUUID(),
      refreshToken = randomToken();
    await this.prisma.userSession.create({
      data: {
        id,
        userId,
        accessJti,
        refreshTokenHash: this.refreshHash(refreshToken),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const result = this.mallSession(
      await this.sessionContract(userId, id, accessJti, refreshToken),
    );
    return {
      ...result,
      user: {
        ...result.user,
        phoneTestMode: true,
        phoneVerified: false,
        phoneVerificationStatus: "pending",
      },
    };
  }

  async mallAccount(userId: string, sessionId: string) {
    const [user, session] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }),
    ]);
    const result = this.mallSession(
      { member: this.toProfile(user) } as SessionContract,
    ).user;
    return {
      ...result,
      phoneTestMode: isH5PhoneTestSession(session.accessJti),
      phoneVerified: Boolean(user.mobileVerifiedAt),
      phoneVerificationStatus: user.mobileVerifiedAt ? "verified" : "pending",
      wechatMiniBound: Boolean(user.wechatOpenId),
    };
  }

  async loginForMall(mobile: string, password: string, referralCode?: string) {
    const user = await this.passwordUser(mobile, password);
    if (!user.mobileVerifiedAt && !user.emailVerifiedAt) {
      throw new UnauthorizedException("请先使用手机验证码验证后登录商城");
    }
    const session = await this.issueSession(user.id);
    if (referralCode) await this.bindReferral(user.id, referralCode);
    return this.mallSession(session);
  }

  async issueMallSession(userId: string, options: MemberSessionOptions = {}) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (
      user.status !== UserStatus.ACTIVE ||
      (!user.mobileVerifiedAt && !user.emailVerifiedAt)
    ) {
      throw new UnauthorizedException("请先完成手机号或邮箱验证");
    }
    return this.mallSession(await this.issueSession(userId, options));
  }

  consumeMobileBindingCode(mobile: string, code: string) {
    return this.consumeSms(mobile, code, "bind_mobile");
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async requestSmsCode(
    mobileInput: string,
    usageInput: string,
  ): Promise<{ expiresIn: number; devCode?: string }> {
    const mobile = normalizedMobile(mobileInput);
    const usage = usageInput.trim() || "register";
    if (!mobile) throw new BadRequestException("手机号格式不正确");
    if (
      !["register", "reset_password", "login", "bind_mobile"].includes(usage)
    ) {
      throw new BadRequestException("验证码用途不正确");
    }
    const recent = await this.prisma.smsCode.count({
      where: { mobile, createdAt: { gt: new Date(Date.now() - 60_000) } },
    });
    if (recent > 0) throw new BadRequestException("请稍后再获取验证码");
    const testMode = envBoolean("ALLOW_TEST_OTP");
    const code = testMode
      ? "123456"
      : String(randomInt(100000, 1000000));
    const stored = await this.prisma.smsCode.create({
      data: {
        mobile,
        usage,
        codeHash: sha256(`${code}:${env("REFRESH_TOKEN_PEPPER")}`),
        expiresAt: new Date(Date.now() + 5 * 60_000),
      },
    });
    if (!testMode) {
      try {
        await this.sms.send(mobile, code, usage);
      } catch (error) {
        await this.prisma.smsCode.delete({ where: { id: stored.id } });
        throw error;
      }
    }
    return { expiresIn: 300, ...(testMode ? { devCode: code } : {}) };
  }

  async registerWithSms(
    input: RegisterInput & { code: string },
  ): Promise<SessionContract> {
    await this.consumeSms(input.mobile, input.code, "register");
    return this.register(input, true);
  }

  async loginWithSms(input: {
    mobile: string;
    code: string;
    consentVersion: string;
    consentSource: string;
    referralCode?: string;
  }) {
    const mobile = normalizedMobile(input.mobile);
    if (!mobile) throw new BadRequestException("手机号格式不正确");
    this.assertConsentVersion(input.consentVersion);
    await this.consumeSms(mobile, input.code, "login");
    const employee = input.referralCode
      ? await this.prisma.commerceEmployee.findFirst({
          where: { referralCode: input.referralCode, active: true },
        })
      : null;
    const user = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { mobile } });
      if (existing && existing.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException("账号不可用，请联系客服核验状态");
      }
      if (existing && !existing.mobileVerifiedAt) {
        await tx.userSession.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      const saved = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              mobileVerifiedAt: new Date(),
              ...(existing.referralEmployeeId || !employee
                ? {}
                : { referralEmployeeId: employee.id }),
            },
          })
        : await tx.user.create({
            data: {
              mobile,
              mobileVerifiedAt: new Date(),
              nickname: `用户${mobile.slice(-4)}`,
              ...(employee ? { referralEmployeeId: employee.id } : {}),
            },
          });
      await this.recordLegalConsent(
        tx,
        saved.id,
        input.consentVersion,
        input.consentSource,
      );
      return saved;
    });
    return this.mallSession(await this.issueSession(user.id));
  }

  private async exchangeWechatMini(input: WechatMiniLoginInput) {
    if (businessWritesPaused(process.env) || shouldPauseWorkers(process.env)) throw new ServiceUnavailableException("系统维护中，小程序登录暂不可用");
    if (input.consentAccepted !== true) throw new BadRequestException("请先阅读并同意用户协议与隐私政策");
    const code = input.code.trim();
    if (!code || code.length > 512) throw new BadRequestException("微信登录凭证缺失或无效");
    this.assertConsentVersion(input.consentVersion);
    const legal = await globalLegalBundle(this.prisma, input.locale ?? "zh-Hans");
    if (!legal || legal.consentVersion !== input.consentVersion) throw new BadRequestException("协议已更新，请重新阅读并同意");
    const { appId, appSecret } = await wechatMiniConfiguration(this.prisma, this.integrationSecrets);
    const response = await fetch(
      `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`,
      { signal: AbortSignal.timeout(15_000) },
    );
    const result = safeJsonObject(await response.json().catch(() => ({})));
    const openId = String(result.openid ?? "").trim();
    const unionId = String(result.unionid ?? "").trim() || null;
    if (!response.ok || Number(result.errcode ?? 0) !== 0 || !/^[A-Za-z0-9_-]{8,128}$/.test(openId)) {
      throw wechatMiniExchangeError(result.errcode);
    }
    await markIntegrationVerified(this.prisma, "wechat_mini");
    return { openId, unionId };
  }

  async bindWechatMini(userId: string, input: WechatMiniLoginInput) {
    const { openId, unionId } = await this.exchangeWechatMini(input);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const [user, owner, unionOwner] = await Promise.all([
        tx.user.findUnique({ where: { id: userId } }),
        tx.user.findUnique({ where: { wechatOpenId: openId } }),
        unionId ? tx.user.findUnique({ where: { wechatUnionId: unionId } }) : null,
      ]);
      if (!user || user.status !== UserStatus.ACTIVE || (!user.mobileVerifiedAt && !user.emailVerifiedAt)) throw new UnauthorizedException('请先使用已验证的手机号或邮箱登录');
      if ((owner && owner.id !== userId) || (unionOwner && unionOwner.id !== userId)
        || (user.wechatOpenId && user.wechatOpenId !== openId) || (unionId && user.wechatUnionId && user.wechatUnionId !== unionId)) {
        throw new ConflictException('微信已关联其他账号，请联系客服核验，不能自动合并账号');
      }
      await tx.user.update({ where: { id: userId }, data: { wechatOpenId: openId, ...(unionId ? { wechatUnionId: unionId } : {}) } });
      await this.recordLegalConsent(tx, userId, input.consentVersion, 'commerce_mini_binding');
      return { bound: true };
    });
  }

  async loginWechatMini(input: WechatMiniLoginInput) {
    const { openId, unionId } = await this.exchangeWechatMini(input);
    const employee = input.referralCode
      ? await this.prisma.commerceEmployee.findFirst({
          where: { referralCode: input.referralCode, active: true },
        })
      : null;
    const user = await this.prisma.$transaction(async (tx) => {
      const [byOpenId, byUnionId] = await Promise.all([
        tx.user.findUnique({ where: { wechatOpenId: openId } }),
        unionId
          ? tx.user.findUnique({ where: { wechatUnionId: unionId } })
          : null,
      ]);
      if (byOpenId && byUnionId && byOpenId.id !== byUnionId.id) {
        throw new ConflictException("微信账号关联存在冲突，请联系客服处理");
      }
      const existing = byUnionId ?? byOpenId;
      if (existing && existing.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException("账号不可用，请联系客服核验状态");
      }
      if (!existing || (!existing.mobileVerifiedAt && !existing.emailVerifiedAt)) return null;
      const saved = await tx.user.update({
            where: { id: existing.id },
            data: {
              wechatOpenId: openId,
              ...(unionId ? { wechatUnionId: unionId } : {}),
              ...(existing.referralEmployeeId || !employee
                ? {}
                : { referralEmployeeId: employee.id }),
            },
          });
      await this.recordLegalConsent(
        tx,
        saved.id,
        input.consentVersion,
        input.consentSource,
      );
      return saved;
    });
    if (!user) return { requiresAccountBinding: true };
    return this.mallSession(await this.issueSession(user.id));
  }

  async loginWechatApp(input: {
    code: string;
    state: string;
    platform: string;
    consentAccepted: boolean;
    consentVersion: string;
    consentSource: string;
  }): Promise<SessionContract> {
    if (process.env.LEGACY_WECHAT_APP_LOGIN_ENABLED !== "true") {
      throw new ServiceUnavailableException("旧版微信登录尚未启用，请使用统一登录接口");
    }
    if (!input.consentAccepted) {
      throw new BadRequestException("请先阅读并同意用户协议与隐私政策");
    }
    this.assertConsentVersion(input.consentVersion);
    const identity = await this.wechatApp.exchange(input);
    const user = await this.prisma.$transaction(async (tx) => {
      const [byOpenId, byUnionId] = await Promise.all([
        tx.user.findUnique({ where: { wechatAppOpenId: identity.openId } }),
        identity.unionId
          ? tx.user.findUnique({ where: { wechatUnionId: identity.unionId } })
          : null,
      ]);
      if (byOpenId && byUnionId && byOpenId.id !== byUnionId.id) {
        throw new ConflictException("微信账号关联存在冲突，请联系客服处理");
      }
      const existing = byUnionId ?? byOpenId;
      if (existing && existing.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException("账号不可用，请联系客服核验状态");
      }
      const saved = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              wechatAppOpenId: identity.openId,
              ...(identity.unionId ? { wechatUnionId: identity.unionId } : {}),
              ...wechatProfileBackfill(existing, identity),
            },
          })
        : await tx.user.create({
            data: {
              wechatAppOpenId: identity.openId,
              ...(identity.unionId ? { wechatUnionId: identity.unionId } : {}),
              nickname: identity.nickname,
              ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}),
              gender: identity.gender,
            },
          });
      await this.recordLegalConsent(
        tx,
        saved.id,
        input.consentVersion,
        input.consentSource,
      );
      return saved;
    });
    return this.issueSession(user.id);
  }

  async bindReferral(userId: string, referralCodeInput: string) {
    const referralCode = referralCodeInput.trim();
    if (!referralCode) return { bound: false };
    const [employee, member] = await Promise.all([
      this.prisma.commerceEmployee.findFirst({
        where: { referralCode, active: true },
        select: { id: true, name: true, wecomUserId: true, mobile: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, mobile: true, mobileVerifiedAt: true },
      }),
    ]);
    if (!employee || !member || isOwnPromoter(member, employee)) {
      return { bound: false };
    }
    const changed = await this.prisma.user.updateMany({
      where: { id: userId, referralEmployeeId: null },
      data: { referralEmployeeId: employee.id },
    });
    return {
      bound: changed.count === 1,
      ...(changed.count ? { employeeName: employee.name } : {}),
    };
  }

  async resetPassword(
    mobileInput: string,
    code: string,
    password: string,
  ): Promise<SessionContract> {
    const mobile = normalizedMobile(mobileInput);
    this.assertPassword(password);
    await this.consumeSms(mobile, code, "reset_password");
    const user = await this.prisma.user.findUnique({ where: { mobile } });
    if (!user || user.status !== UserStatus.ACTIVE || !user.mobileVerifiedAt) {
      throw new BadRequestException("未找到可重置的账号");
    }
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hash(password, 12) },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return this.issueSession(user.id);
  }

  async requestAccountDeletion(
    userId: string,
  ): Promise<{ executeAfter: string }> {
    const executeAfter = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: UserStatus.DELETION_PENDING },
      }),
      this.prisma.accountDeletionRequest.create({
        data: { userId, executeAfter },
      }),
      this.prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.pushInstallation.updateMany({
        where: { userId },
        data: { enabled: false },
      }),
    ]);
    return { executeAfter: executeAfter.toISOString() };
  }

  async profile(userId: string): Promise<MemberProfileContract> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    return this.toProfile(user);
  }

  async issueSession(
    userId: string,
    { sessionId = randomUUID(), product }: MemberSessionOptions = {},
  ): Promise<SessionContract> {
    const site = process.env.DEPLOYMENT_SITE ?? "cn";
    const lifetimeDays = site === "cn" && (product === "say-ring" || product === "saydian-app-cn")
      ? chinaWearableAppSessionDays
      : defaultSessionDays;
    const createdAt = new Date();
    const accessJti = randomUUID();
    const refreshToken = randomToken();
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        accessJti,
        refreshTokenHash: this.refreshHash(refreshToken),
        createdAt,
        expiresAt: new Date(createdAt.getTime() + lifetimeDays * dayMs),
      },
    });
    return this.sessionContract(userId, sessionId, accessJti, refreshToken);
  }

  private async sessionContract(
    userId: string,
    sessionId: string,
    accessJti: string,
    refreshToken: string,
  ): Promise<SessionContract> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const expiresAt = new Date(Date.now() + accessLifetimeSeconds * 1000);
    const accessToken = sign(
      { sub: user.id, sid: sessionId, typ: "access" },
      env("ACCESS_TOKEN_SECRET"),
      {
        algorithm: "HS256",
        expiresIn: accessLifetimeSeconds,
        jwtid: accessJti,
        issuer: authIssuer(),
        audience: authAudience(),
      },
    );
    return {
      accessToken,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
      member: this.toProfile(user),
      ...(isH5PhoneTestSession(accessJti) ? { phoneTestMode: true } : {}),
    };
  }

  private toProfile(user: {
    id: string;
    compatibilityId: number;
    legacyMemberId: string | null;
    mobile: string | null;
    nickname: string;
    avatarUrl: string | null;
    gender: string;
    birthday: Date | null;
    heightCm: { toNumber(): number } | null;
    weightKg: { toNumber(): number } | null;
    email?: string | null;
    locale?: string | null;
  }): MemberProfileContract {
    const mobileMasked = maskMobile(user.mobile);
    return {
      id: user.id,
      ...(user.legacyMemberId ? { legacyMemberId: user.legacyMemberId } : {}),
      ...(mobileMasked ? { mobileMasked } : {}),
      ...{
        memberNo: String(user.compatibilityId),
        // Existing international App releases read this display-only field on “My”.
        promo_code: String(user.compatibilityId),
        ...(user.mobile
          ? { phoneMasked: maskedIdentifier("sms", user.mobile) }
          : {}),
        ...(user.email
          ? { emailMasked: maskedIdentifier("email", user.email) }
          : {}),
        locale: globalLocale(user.locale),
      },
      nickname: user.nickname,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      gender:
        user.gender === "MALE"
          ? "male"
          : user.gender === "FEMALE"
            ? "female"
            : "unspecified",
      ...(user.birthday
        ? { birthday: user.birthday.toISOString().slice(0, 10) }
        : {}),
      ...(user.heightCm ? { heightCm: user.heightCm.toNumber() } : {}),
      ...(user.weightKg ? { weightKg: user.weightKg.toNumber() } : {}),
    };
  }

  private refreshHash(token: string): string {
    return sha256(`${token}:${env("REFRESH_TOKEN_PEPPER")}`);
  }

  private assertPassword(password: string): void {
    if (password.length < 8 || password.length > 72) {
      throw new BadRequestException("密码需为8至72个字符");
    }
  }

  private assertConsentVersion(version: string): void {
    if (!version.trim() || version.length > 80) {
      throw new BadRequestException("请先阅读并同意用户协议与隐私政策");
    }
  }

  /** Internal caller has atomically consumed a gift-only SMS challenge. */
  async memberForVerifiedGiftMobile(tx: Prisma.TransactionClient, mobile: string, version: string) {
    const legal = await globalLegalBundle(tx, "en", "saydian-global");
    if (!legal || version !== legal.consentVersion) throw new ConflictException("商城协议已更新或暂不可用，请重新阅读并同意");
    const existing = await tx.user.findUnique({ where: { mobile } });
    if (existing && existing.status !== UserStatus.ACTIVE) throw new UnauthorizedException("账号不可用，请联系客服");
    if (existing && !existing.mobileVerifiedAt) await tx.userSession.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
    const user = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { mobileVerifiedAt: new Date() } })
      : await tx.user.create({ data: { mobile, mobileVerifiedAt: new Date(), nickname: `用户${mobile.slice(-4)}` } });
    await this.recordLegalConsent(tx, user.id, version, "commerce_gift_sms");
    return user;
  }

  private async recordLegalConsent(
    tx: Prisma.TransactionClient,
    userId: string,
    version: string,
    source: string,
  ) {
    for (const documentType of ["user_agreement", "privacy_policy"]) {
      await tx.consentRecord.upsert({
        where: {
          userId_documentType_version: { userId, documentType, version },
        },
        create: { userId, documentType, version, source },
        update: { withdrawnAt: null, source },
      });
    }
  }

  private mallSession(session: SessionContract) {
    return {
      token: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
      user: {
        id: session.member.id,
        nickname: session.member.nickname,
        mobile:
          session.member.phoneMasked ?? session.member.mobileMasked ?? null,
        ...{
          memberNo: session.member.memberNo ?? null,
          promo_code: session.member.promo_code ?? null,
          emailMasked: session.member.emailMasked ?? null,
          phoneMasked: session.member.phoneMasked ?? null,
        },
        avatarUrl: session.member.avatarUrl ?? null,
      },
    };
  }

  private async consumeSms(
    mobileInput: string,
    code: string,
    usage: string,
  ): Promise<void> {
    const mobile = normalizedMobile(mobileInput);
    if (!mobile || !/^\d{6}$/.test(code)) {
      throw new BadRequestException("验证码不正确");
    }
    const record = await this.prisma.smsCode.findFirst({
      where: {
        mobile,
        usage,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!record || record.attempts >= 5) {
      throw new BadRequestException("验证码不正确或已过期");
    }
    const submittedHash = sha256(`${code}:${env("REFRESH_TOKEN_PEPPER")}`);
    if (!secureEqual(record.codeHash, submittedHash)) {
      await this.prisma.smsCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException("验证码不正确或已过期");
    }
    const consumed = await this.prisma.smsCode.updateMany({
      where: { id: record.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException("验证码不正确或已过期");
    }
  }
}

function safeJsonObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function wechatProfileBackfill(
  existing: {
    nickname: string;
    avatarUrl: string | null;
    gender: string;
  },
  identity: WechatAppIdentity,
): Prisma.UserUpdateInput {
  return {
    ...(!existing.avatarUrl && identity.avatarUrl
      ? { avatarUrl: identity.avatarUrl }
      : {}),
    ...(existing.nickname === "微信用户" && identity.nickname !== "微信用户"
      ? { nickname: identity.nickname }
      : {}),
    ...(existing.gender === "UNSPECIFIED" && identity.gender !== "UNSPECIFIED"
      ? { gender: identity.gender }
      : {}),
  };
}

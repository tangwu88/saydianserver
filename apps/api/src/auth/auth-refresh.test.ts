import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GlobalLegalProduct } from "./global-legal";
import { AuthService } from "./auth.service";
import type { PrismaService } from "../common/prisma.service";
import type { SmsAdapterService } from "./sms-adapter.service";
import type { IntegrationSecretsService } from "../common/integration-secrets.service";
import type { WechatAppAuthService } from "./wechat-app-auth.service";

describe("refresh token rotation", () => {
  beforeEach(() => {
    process.env.ACCESS_TOKEN_SECRET = "test-access-secret-with-at-least-32-characters";
    process.env.REFRESH_TOKEN_PEPPER = "test-refresh-pepper-with-at-least-32-chars";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const day = 86_400_000;
  const issuedAt = new Date("2026-12-10T08:00:00Z");
  function memberSession() {
    const user = { id: "member", status: "ACTIVE", compatibilityId: 1, nickname: "Test", emailVerifiedAt: issuedAt };
    const db = {
      userSession: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      user: { findUniqueOrThrow: vi.fn().mockResolvedValue(user) },
    };
    const service = new AuthService(db as unknown as PrismaService, {} as SmsAdapterService,
      {} as IntegrationSecretsService, {} as WechatAppAuthService);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(issuedAt);
    return { service, db, user };
  }

  it.each<[string | undefined, GlobalLegalProduct | undefined, number]>([
    ["cn", "say-ring", 365],
    [undefined, "say-ring", 365],
    ["cn", "saydian-app-cn", 365],
    [undefined, "saydian-app-cn", 365],
    ["cn", "saydian-global", 30],
    ["cn", undefined, 30],
    ["us", "say-ring", 30],
    ["us", "saydian-app-cn", 30],
  ])("site %s product %s gets %i days from authentication", async (site, product, days) => {
    vi.stubEnv("DEPLOYMENT_SITE", site);
    const { service, db, user } = memberSession();
    const result = await service.issueSession(user.id, { product });
    expect(db.userSession.create.mock.calls[0]![0].data).toMatchObject({
      createdAt: issuedAt, expiresAt: new Date(issuedAt.getTime() + days * day),
    });
    expect(result.expiresAt).toBe(new Date(issuedAt.getTime() + 15 * 60_000).toISOString());
  });

  it.each(["say-ring", "saydian-app-cn"] as const)(
    "applies the app term to %s code login and preserves the storefront term",
    async (product) => {
      vi.stubEnv("DEPLOYMENT_SITE", "cn");
      const { service, db, user } = memberSession();
      const sessionId = "2a4ab169-ca47-4434-a1a9-a98fbf9b36f1";
      await service.issueMallSession(user.id, { sessionId });
      expect(db.userSession.create.mock.calls[0]![0].data).toMatchObject({
        id: sessionId, expiresAt: new Date(issuedAt.getTime() + 30 * day),
      });
      const result = await service.issueMallSession(user.id, { product });
      expect(result.user.id).toBe(user.id);
      expect(db.userSession.create.mock.calls[1]![0].data.expiresAt).toEqual(new Date(issuedAt.getTime() + 365 * day));
    },
  );

  it.each([30, 365])("rotates without extending an existing %i-day session and rejects the exact deadline", async (days) => {
    const { service, db, user } = memberSession();
    const deadline = new Date(issuedAt.getTime() + days * day);
    db.userSession.findUnique.mockResolvedValue({
      id: "session", userId: user.id, user, revokedAt: null, createdAt: issuedAt, expiresAt: deadline,
    });
    vi.setSystemTime(deadline.getTime() - 1);
    const refreshed = await service.refresh("synthetic-refresh");
    expect(db.userSession.updateMany).toHaveBeenCalledOnce();
    const rotation = db.userSession.updateMany.mock.calls[0]![0];
    expect(rotation.data).not.toHaveProperty("expiresAt");
    expect(rotation.where).toMatchObject({ revokedAt: null, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" } });
    vi.setSystemTime(deadline);
    await expect(service.refresh(refreshed.refreshToken)).rejects.toMatchObject({ status: 401 });
    expect(db.userSession.updateMany).toHaveBeenCalledOnce();
  });

  it.each(["revoked", "disabled"])("rejects a %s member session before its annual deadline", async (state) => {
    const { service, db, user } = memberSession();
    db.userSession.findUnique.mockResolvedValue({
      id: "session", userId: user.id, user: { ...user, status: state === "disabled" ? "DISABLED" : "ACTIVE" },
      revokedAt: state === "revoked" ? issuedAt : null, expiresAt: new Date(issuedAt.getTime() + 365 * day),
    });
    await expect(service.refresh("synthetic-refresh")).rejects.toMatchObject({ status: 401 });
    expect(db.userSession.updateMany).not.toHaveBeenCalled();
  });

  it("allows only one winner when the same refresh token is used concurrently", async () => {
    let rotationClaims = 0;
    const user = {
      id: "0de70c95-3332-485a-8243-dc539a297622",
      legacyMemberId: null,
      mobile: "13800000000",
      passwordHash: "$2b$12$example",
      status: "ACTIVE",
      nickname: "测试用户",
      avatarUrl: null,
      gender: "UNSPECIFIED",
      birthday: null,
      heightCm: null,
      weightKg: null,
    };
    const prisma = {
      userSession: {
        findUnique: async () => ({
          id: "4068963f-9dd7-4807-ac5e-9118fa1a6272",
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user,
        }),
        updateMany: async () => ({ count: rotationClaims++ === 0 ? 1 : 0 }),
      },
      user: { findUniqueOrThrow: async () => user },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      { send: async () => undefined } as unknown as SmsAdapterService,
      {} as IntegrationSecretsService,
      {} as WechatAppAuthService,
    );
    const results = await Promise.allSettled([
      service.refresh("same-refresh-token"),
      service.refresh("same-refresh-token"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });
});

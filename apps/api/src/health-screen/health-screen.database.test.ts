import { Module } from "@nestjs/common";
import { AdminService } from "../admin/admin.service";
import { NestFactory } from "@nestjs/core";
import { sign } from "jsonwebtoken";
import { UserAuthGuard } from "../common/user-auth.guard";
import { authAudience, authIssuer } from "../common/deployment-realm";
import { RingExperienceService } from "../ring-experience/ring-experience.service";
import { SayRingCardiovascularShareController } from "./say-ring-cardiovascular-share.controller";
import { CnCardiovascularController } from "./cn-cardiovascular.controller";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { MemberScreenLogin } from "./member-screen-login";
import { HealthScreenService } from "./health-screen.service";
import { HealthReportsController } from "../reports/health-reports.controller";
import { HealthReportsService } from "../reports/health-reports.service";
import { SleepReportsService } from "../reports/sleep-reports.service";
import { PrismaService } from "../common/prisma.service";
import type { IntegrationSecretsService } from "../common/integration-secrets.service";
import {
  authorizeScreen,
  analysisConsent,
  availableAnalysisCredits,
  lockReportCredits,
  restoreAnalysisCredit,
  draftRules,
  CARDIOVASCULAR_SETTING,
  type ScreenActor,
} from "@saydian/health-domain";

describe.runIf(process.env.RUN_HEALTH_SCREEN_DATABASE_TESTS === "1")(
  "isolated PostgreSQL health screen",
  () => {
    const tag = "hs-" + randomUUID(),
      userId = randomUUID(),
      otherId = randomUUID(),
      superId = randomUUID(),
      auditorId = randomUUID(),
      opsId = randomUUID(),
      partnerId = randomUUID(),
      otherPartnerId = randomUUID();
    const admin: ScreenActor = { type: "ADMIN", id: superId },
      auditor: ScreenActor = { type: "ADMIN", id: auditorId },
      partner: ScreenActor = { type: "PARTNER", id: partnerId };
    let db: PrismaClient, svc: HealthScreenService, levelId: string;
    const rules: string[] = [];
    const now = new Date();
    beforeAll(async () => {
      const url = new URL(process.env.DATABASE_URL || "");
      if (
        !["127.0.0.1", "localhost"].includes(url.hostname) ||
        !url.pathname.includes("health_screen_test")
      )
        throw Error("Requires dedicated loopback health_screen_test database");
      vi.stubEnv("H5_DEMO_ENABLED", "false");
      vi.stubEnv("WORKER_OUTBOUND_PAUSED", "false");
      vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
      vi.stubEnv("MAINTENANCE_READ_ONLY", "false");
      db = new PrismaClient();
      svc = new HealthScreenService(
        db as PrismaService,
        {
          resolve: async () => ({
            apiKey: "SYNTHETIC_NEVER_SENT",
            baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
            model: "qwen-plus",
          }),
        } as unknown as IntegrationSecretsService,
      );
      await db.appSetting.upsert({
        where: { key: "member_health_screen" },
        create: { key: "member_health_screen", value: { enabled: true } },
        update: { value: { enabled: true } },
      });
      await db.integrationConfig.upsert({
        where: { key: "ai" },
        create: {
          key: "ai",
          state: "CONFIGURED",
          publicConfig: {
            provider: "compatible",
            baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
            model: "qwen-plus",
          },
        },
        update: {
          state: "CONFIGURED",
          publicConfig: {
            provider: "compatible",
            baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
            model: "qwen-plus",
          },
        },
      });
      for (const [id, role] of [
        [superId, "SUPER_ADMIN"],
        [auditorId, "HEALTH_AUDITOR"],
        [opsId, "APP_OPERATIONS"],
      ] as const)
        await db.adminUser.create({
          data: {
            id,
            username: tag + id,
            displayName: "SYNTHETIC",
            passwordHash: "not-a-login-password",
            role,
            roles: [role],
          },
        });
      const level = await db.partnerLevel.upsert({
        where: { code: "distribution-1" },
        create: { code: "distribution-1", name: "QA strategic" },
        update: { active: true },
      });
      levelId = level.id;
      for (const id of [partnerId, otherPartnerId])
        await db.brandPartner.create({
          data: {
            id,
            partnerNo: tag + id,
            username: tag + id,
            name: "SYNTHETIC",
            passwordHash: "not-a-login-password",
            promotionCode: tag + id,
            levelId,
          },
        });
      await db.globalLegalDocument.create({
        data: {
          documentType: "health_ai_analysis",
          version: tag,
          locale: "zh-Hans",
          title: "Synthetic analysis notice",
          contentHtml: "<p>Only test</p>",
          active: true,
          reviewed: true,
          publishedAt: now,
        },
      });
      for (const id of [userId, otherId])
        await db.user.create({
          data: {
            id,
            nickname: "SYNTHETIC HEALTH QA",
            weightKg: 70,
            locale: "zh-Hans",
            gender: "MALE",
            birthday: new Date("1980-01-01"),
            partnerId: id === userId ? partnerId : otherPartnerId,
            healthProfile: {
              create: {
                timezone: "Asia/Shanghai",
                screenName: "合成测评会员",
                analysisConsentVersion: tag,
                analysisConsentedAt: now,
              },
            },
          },
        });
      await db.healthRecord.createMany({
        data: Array.from({ length: 95 }, (_, i) => ({
          userId,
          clientRecordId: tag + i,
          metric: "HEART_RATE",
          observedAt: new Date(now.valueOf() - i * 86400000),
          timezoneOffsetMinutes: 480,
          values: { bpm: 68 + (i % 10) },
          unit: "bpm",
          quality: "VALID",
          sourcePlatform: "qa",
          sourceOrigin: "watch_history",
          sourceModel: "SYNTHETIC",
          sourceMetadata: { timeBasis: "sdk" },
        })),
      });
      await db.reportCreditLedger.create({
        data: {
          userId,
          type: "ADMIN_ADJUSTMENT",
          delta: 5,
          balanceAfter: 5,
          sourceType: "qa",
          sourceId: tag,
          idempotencyKey: tag,
        },
      });
    }, 30000);
    it("adjusts only the selected member and reuses a successfully committed credit adjustment", async () => {
      const id = randomUUID();
      const adminService = new AdminService(db as PrismaService, {} as IntegrationSecretsService);
      const operator = { id: superId, role: "SUPER_ADMIN" };
      const input = { delta: 4, reason: "补充测试次数", idempotencyKey: randomUUID() };
      await db.user.create({ data: { id, nickname: "SYNTHETIC CREDIT ADJUSTMENT" } });
      try {
        const otherBalance = await availableAnalysisCredits(db, otherId);
        expect(await adminService.memberAnalysisCredits(operator, id)).toEqual({ remainingCredits: 0 });
        await expect(adminService.adjustMemberAnalysisCredits(
          { id: auditorId, role: "HEALTH_AUDITOR" }, id, tag, input,
        )).rejects.toMatchObject({ status: 403 });
        await expect(adminService.memberAnalysisCredits(
          { role: "APP_OPERATIONS" }, id,
        )).rejects.toMatchObject({ status: 403 });
        expect(await adminService.adjustMemberAnalysisCredits(operator, id, tag, input)).toEqual({
          remainingCredits: 4,
          repeated: false,
        });
        expect(await adminService.adjustMemberAnalysisCredits(operator, id.toUpperCase(), tag, input)).toEqual({
          remainingCredits: 4,
          repeated: true,
        });
        await expect(adminService.adjustMemberAnalysisCredits(operator, id, tag, {
          ...input, delta: 9,
        })).rejects.toMatchObject({ status: 409 });
        await expect(adminService.adjustMemberAnalysisCredits(operator, otherId, tag, input))
          .rejects.toMatchObject({ status: 409 });
        expect(await availableAnalysisCredits(db, id)).toBe(4);
        expect(await availableAnalysisCredits(db, otherId)).toBe(otherBalance);
        expect(await db.reportCreditLedger.findMany({ where: { userId: id } })).toMatchObject([
          { delta: 4, balanceAfter: 4, membershipId: null, expiresAt: null, note: input.reason },
        ]);
        expect(await db.auditLog.findMany({ where: { entityId: id } })).toMatchObject([{
          actorId: superId,
          action: "MEMBER_ANALYSIS_CREDITS_ADJUSTED",
          beforeJson: { remainingCredits: 0 },
          afterJson: { remainingCredits: 4, delta: 4, reason: input.reason },
        }]);
      } finally {
        await db.auditLog.deleteMany({ where: { entityId: id } });
        await db.user.delete({ where: { id } });
      }
    });

    it("spends the earliest available membership credits before standalone credits and rejects overdrafts", async () => {
      const id = randomUUID();
      const offer = await db.healthReportOffer.create({ data: {
        code: id, offerKey: id, title: "Synthetic report offer", description: "Fixture only",
        entitlement: "MEMBERSHIP", priceCents: 1, creditCount: 12, platforms: [],
      } });
      const operator = { id: superId, role: "SUPER_ADMIN" };
      const adminService = new AdminService(db as PrismaService, {} as IntegrationSecretsService);
      await db.user.create({ data: { id, nickname: "SYNTHETIC CREDIT SOURCES" } });
      try {
        const baseTime = Date.now();
        const membership = (credits: number, startsInHours: number, expiresInHours: number) =>
          db.healthMembership.create({ data: {
            userId: id, offerId: offer.id, status: "ACTIVE", creditsGranted: credits, remainingCredits: credits,
            startsAt: new Date(baseTime + startsInHours * 3_600_000),
            expiresAt: new Date(baseTime + expiresInHours * 3_600_000),
          } });
        const expired = await membership(11, -4, -2);
        const early = await membership(2, -2, 1);
        const late = await membership(3, -2, 4);
        const future = await membership(12, 2, 4);
        await adminService.adjustMemberAnalysisCredits(operator, id, tag, {
          delta: 4, reason: "合成赠送次数", idempotencyKey: randomUUID(),
        });
        expect(await availableAnalysisCredits(db, id)).toBe(9);
        await expect(adminService.adjustMemberAnalysisCredits(operator, id, tag, {
          delta: -10, reason: "扣减校验", idempotencyKey: randomUUID(),
        })).rejects.toMatchObject({ status: 409 });

        const deduction = { delta: -7, reason: "回收合成次数", idempotencyKey: randomUUID() };
        expect(await adminService.adjustMemberAnalysisCredits(operator, id, tag, deduction)).toEqual({
          remainingCredits: 2, repeated: false,
        });
        expect(await adminService.adjustMemberAnalysisCredits(operator, id, tag, deduction)).toEqual({
          remainingCredits: 2, repeated: true,
        });
        expect(await db.reportCreditLedger.findMany({
          where: { userId: id, note: deduction.reason },
          orderBy: { balanceAfter: "desc" },
        })).toMatchObject([
          { membershipId: early.id, delta: -2, balanceAfter: 7 },
          { membershipId: late.id, delta: -3, balanceAfter: 4 },
          { membershipId: null, delta: -2, balanceAfter: 2 },
        ]);
        const balances = await db.healthMembership.findMany({
          where: { userId: id },
          select: { id: true, remainingCredits: true },
        });
        expect(Object.fromEntries(balances.map(row => [row.id, row.remainingCredits]))).toEqual({
          [expired.id]: 11, [early.id]: 0, [late.id]: 0, [future.id]: 12,
        });
        expect(await availableAnalysisCredits(db, id)).toBe(2);
        expect(await db.auditLog.count({ where: { entityId: id } })).toBe(2);
      } finally {
        await db.auditLog.deleteMany({ where: { entityId: id } });
        await db.user.delete({ where: { id } });
        await db.healthReportOffer.delete({ where: { id: offer.id } });
      }
    });

    it("serializes concurrent deductions and denies writes for members pending deletion", async () => {
      const id = randomUUID();
      const operator = { id: superId, role: "SUPER_ADMIN" };
      const adminService = new AdminService(db as PrismaService, {} as IntegrationSecretsService);
      await db.user.create({ data: { id, nickname: "SYNTHETIC CREDIT CONCURRENCY" } });
      try {
        await adminService.adjustMemberAnalysisCredits(operator, id, tag, {
          delta: 2, reason: "合成赠送次数", idempotencyKey: randomUUID(),
        });
        const results = await Promise.allSettled([id, id.toUpperCase()].map(memberId =>
          adminService.adjustMemberAnalysisCredits(operator, memberId, tag, {
            delta: -2, reason: "并发扣减测试", idempotencyKey: randomUUID(),
          }),
        ));
        expect(results.filter(result => result.status === "fulfilled")).toEqual([
          { status: "fulfilled", value: { remainingCredits: 0, repeated: false } },
        ]);
        expect(results.filter(result => result.status === "rejected")).toMatchObject([
          { status: "rejected", reason: { status: 409 } },
        ]);
        expect(await availableAnalysisCredits(db, id)).toBe(0);

        await db.user.update({ where: { id }, data: { status: "DELETION_PENDING" } });
        await expect(adminService.adjustMemberAnalysisCredits(operator, id, tag, {
          delta: 9, reason: "注销状态测试", idempotencyKey: randomUUID(),
        })).rejects.toMatchObject({ status: 409 });
        expect(await db.reportCreditLedger.count({ where: { userId: id } })).toBe(2);
      } finally {
        await db.auditLog.deleteMany({ where: { entityId: id } });
        await db.user.delete({ where: { id } });
      }
    });

    it("requires profile after access checks, persists only missing fields and leaves App nickname intact", async () => {
      const id = randomUUID();
      await db.user.create({ data: { id, nickname: "微信用户", partnerId } });
      try {
        const self: ScreenActor = { type: "MEMBER", id };
        expect((await svc.profileGate(id, self)).missing).toEqual([
          "name",
          "gender",
          "birthday",
          "weightKg",
        ]);
        await expect(svc.load(id, 7, self)).rejects.toMatchObject({
          status: 428,
        });
        await expect(
          svc.records(id, { days: "7" }, self),
        ).rejects.toMatchObject({ status: 428 });
        await expect(svc.load(userId, 7, self)).rejects.toMatchObject({
          status: 403,
        });
        expect((await svc.profileGate(id, partner)).canComplete).toBe(false);
        const fields = {
          name: "示例小林",
          gender: "FEMALE",
          birthday: "2016-02-29",
          weightKg: 35,
        };
        await expect(
          svc.completeProfile(id, fields, partner),
        ).rejects.toMatchObject({ status: 403 });
        await expect(
          svc.completeProfile(id, { ...fields, birthday: "2015-02-29" }, self),
        ).rejects.toMatchObject({ status: 400 });
        await expect(
          svc.completeProfile(id, { ...fields, userId }, self),
        ).rejects.toMatchObject({ status: 400 });
        expect((await svc.completeProfile(id, fields, self)).missing).toEqual(
          [],
        );
        expect((await svc.load(id, 7, self)).member).toMatchObject({
          id,
          nickname: "示例小林",
          gender: "FEMALE",
          weightKg: 35,
        });
        expect(
          (await db.user.findUniqueOrThrow({ where: { id } })).nickname,
        ).toBe("微信用户");
        await expect(
          svc.completeProfile(id, { weightKg: 90 }, admin),
        ).rejects.toMatchObject({ status: 409 });
        await db.user.update({ where: { id }, data: { birthday: null } });
        await expect(svc.updates(id, 7, self)).rejects.toMatchObject({
          status: 428,
        });
      } finally {
        await db.user.delete({ where: { id } });
      }
    });
    it("edits existing personal details with a version check and keeps the member number and measurements", async () => {
      const id = randomUUID(),
        self: ScreenActor = { type: "MEMBER", id };
      await db.user.create({
        data: {
          id,
          nickname: "隔离编辑验收",
          gender: "MALE",
          birthday: new Date("1986-01-01"),
          weightKg: 71,
          heightCm: 170.25,
          partnerId,
          healthProfile: { create: { screenName: "原姓名" } },
        },
      });
      try {
        const gate = await svc.profileGate(id, self);
        const input = {
          expectedRevision: gate.revision,
          name: "已更新姓名",
          birthday: "2015-01-01",
          gender: "FEMALE",
          weightKg: 36.5,
          heightCm: 141.25,
        };
        await expect(
          svc.completeProfile(id, input, partner),
        ).rejects.toMatchObject({ status: 403 });
        await expect(
          svc.completeProfile(id, { ...input, heightCm: 401 }, self),
        ).rejects.toMatchObject({ status: 400 });
        const saved = await svc.completeProfile(id, input, self);
        expect(saved.memberNo).toBe(gate.memberNo);
        expect(saved.profile).toMatchObject({
          name: input.name,
          heightCm: 141.25,
          weightKg: 36.5,
          gender: "FEMALE",
        });
        await expect(
          svc.completeProfile(
            id,
            { expectedRevision: gate.revision, weightKg: 68 },
            admin,
          ),
        ).rejects.toMatchObject({ status: 409 });
        const changes = await Promise.allSettled(
          [65, 67].map((weightKg) =>
            svc.completeProfile(
              id,
              { expectedRevision: saved.revision, weightKg },
              admin,
            ),
          ),
        );
        expect(changes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(changes.find((r) => r.status === "rejected")).toMatchObject({
          reason: { status: 409 },
        });
        const current = await svc.profileGate(id, self);
        await svc.completeProfile(
          id,
          { expectedRevision: current.revision, heightCm: null },
          self,
        );
        expect((await svc.load(id, 7, self)).member).toMatchObject({
          id,
          gender: "FEMALE",
          nickname: "已更新姓名",
          heightCm: null,
          memberNo: gate.memberNo,
        });
        expect(await db.healthRecord.count({ where: { userId: id } })).toBe(0);
        expect(
          await db.user.findUniqueOrThrow({
            where: { id },
            select: { nickname: true },
          }),
        ).toEqual({ nickname: "隔离编辑验收" });
        const audit = await db.auditLog.findMany({
          where: {
            action: "MEMBER_HEALTH_SCREEN_PROFILE_UPDATED",
            entityId: id,
          },
        });
        expect(audit).toHaveLength(3);
        expect(JSON.stringify(audit.map((r) => r.afterJson))).not.toContain(
          input.name,
        );
      } finally {
        await db.user.delete({ where: { id } });
      }
    });
    it("separates scan and desktop secrets, consumes once and revokes with the parent member session", async () => {
      const login = new MemberScreenLogin(db as unknown as PrismaService);
      const orig = await db.userSession.create({
        data: {
          userId,
          accessJti: randomUUID(),
          refreshTokenHash: randomUUID(),
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      const user = { id: userId, sessionId: orig.id };
      try {
        const req = await login.createQr();
        const token = new URLSearchParams(
          new URL(req.scanUrl).hash.split("?")[1],
        ).get("scan")!;
        expect(req.scanUrl).not.toContain(req.poll);
        expect((await login.inspect(token)).match).toBe(req.match);
        expect(await login.poll(req.poll)).toEqual({ status: "pending" });
        await expect(login.poll(token)).rejects.toMatchObject({ status: 410 });
        await expect(
          login.approve(token, { ...user, id: otherId }),
        ).rejects.toMatchObject({ status: 401 });
        await login.approve(token, user);
        const results = await Promise.allSettled([
          login.poll(req.poll),
          login.poll(req.poll),
        ]);
        const valid = results.flatMap((r) =>
          r.status === "fulfilled" && "token" in r.value
            ? [r.value.token!]
            : [],
        );
        expect(valid).toHaveLength(1);
        expect((await login.resolve(valid[0]!)).id).toBe(userId);
        const sms = await login.exchange(user);
        await login.logout(sms.token);
        await expect(login.resolve(sms.token)).rejects.toMatchObject({
          status: 401,
        });
        const cancelled = await login.createQr();
        await login.cancel(cancelled.poll);
        await expect(login.poll(cancelled.poll)).rejects.toMatchObject({
          status: 410,
        });
        await db.userSession.update({
          where: { id: orig.id },
          data: { revokedAt: new Date() },
        });
        await expect(login.resolve(valid[0]!)).rejects.toMatchObject({
          status: 401,
        });
      } finally {
        await db.userSession.delete({ where: { id: orig.id } });
      }
    });
    afterAll(async () => {
      if (!db) return;
      const analyses = await db.memberHealthAnalysis.findMany({
        where: { userId: { in: [userId, otherId] } },
        select: { id: true },
      });
      await db.outboxEvent.deleteMany({
        where: { aggregateId: { in: analyses.map((x) => x.id) } },
      });
      await db.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
      await db.healthScoreRuleVersion.deleteMany({
        where: { id: { in: rules } },
      });
      await db.brandPartner.deleteMany({
        where: { id: { in: [partnerId, otherPartnerId] } },
      });
      await db.adminUser.deleteMany({
        where: { id: { in: [superId, auditorId, opsId] } },
      });
      await db.globalLegalDocument.deleteMany({ where: { version: tag } });
      await db.auditLog.deleteMany({
        where: {
          actorId: {
            in: [superId, auditorId, opsId, partnerId, otherPartnerId],
          },
        },
      });
      await db.$disconnect();
      vi.unstubAllEnvs();
    });
    it("loads complete 90-day windows without the old 31-day truncation", async () => {
      const r = await svc.load(userId, "90", admin);
      expect(r.coverageDays).toBe(90);
      expect(r.recordCount).toBe(90);
      expect(r.series[0]!.points).toHaveLength(90);
      expect(r.score.total).toBeNull();
    });
    it("rejects non-health admins, cross-partner reads and downgraded strategic level", async () => {
      await expect(
        svc.load(userId, 7, { type: "ADMIN", id: opsId }),
      ).rejects.toThrow();
      await expect(svc.load(otherId, 7, partner)).rejects.toThrow();
      await db.partnerLevel.update({
        where: { id: levelId },
        data: { active: false },
      });
      await expect(svc.load(userId, 7, partner)).rejects.toThrow();
      await db.partnerLevel.update({
        where: { id: levelId },
        data: { active: true },
      });
      expect((await svc.load(userId, 7, partner)).member.id).toBe(userId);
    });
    it("audits access and requires an explicit reason for auditor record inspection", async () => {
      await expect(svc.records(userId, { days: "7" }, auditor)).rejects.toThrow(
        "原因",
      );
      const r = await svc.records(
        userId,
        { days: "90", reason: "合成会员数据回归验证" },
        auditor,
        "qa-request",
      );
      expect(r.items).toHaveLength(50);
      expect(r.nextCursor).toBeTruthy();
      const second = await svc.records(
        userId,
        { days: "90", reason: "合成会员数据回归验证", cursor: r.nextCursor! },
        auditor,
      );
      expect(second.items).toHaveLength(40);
      expect(new Set([...r.items, ...second.items].map((x) => x.id)).size).toBe(
        90,
      );
      const times = [...r.items, ...second.items].map((x) => x.measuredAt);
      expect(times).toEqual([...times].sort().reverse());
      expect(
        await db.auditLog.count({ where: { requestId: "qa-request" } }),
      ).toBe(1);
    });
    it("does not restore a removed health role through the legacy primary role", async () => {
      await db.adminUser.update({
        where: { id: superId },
        data: { roles: ["APP_OPERATIONS"] },
      });
      try {
        await expect(svc.load(userId, 7, admin)).rejects.toThrow();
      } finally {
        await db.adminUser.update({
          where: { id: superId },
          data: { roles: ["SUPER_ADMIN"] },
        });
      }
    });
    it("creates one analysis and debits once for simultaneous different request keys", async () => {
      const screen = await svc.load(userId, 7, partner),
        requests = Array.from({ length: 4 }, () => ({
          days: 7,
          inputDigest: screen.dataDigest,
          requestKey: randomUUID(),
        }));
      const results = await Promise.all(
        requests.map((input) => svc.generate(userId, input, partner)),
      );
      expect(new Set(results.map((r) => r.id)).size).toBe(1);
      const id = results[0]!.id;
      expect(
        await db.reportCreditLedger.count({
          where: { memberHealthAnalysisId: id, type: "CONSUME" },
        }),
      ).toBe(1);
      expect(await db.outboxEvent.count({ where: { aggregateId: id } })).toBe(
        1,
      );
      expect((await svc.generate(userId, requests[0], partner)).id).toBe(id);
    });
    it("does not expose analysis results after member reassignment or consent withdrawal", async () => {
      const row = await db.memberHealthAnalysis.findFirstOrThrow({
        where: { userId, consentBypass: false },
      });
      await db.user.update({
        where: { id: userId },
        data: { partnerId: otherPartnerId },
      });
      await expect(svc.result(userId, row.id, partner)).rejects.toThrow();
      await expect(authorizeScreen(db, partner, userId)).rejects.toThrow();
      await db.user.update({ where: { id: userId }, data: { partnerId } });
      await db.healthProfile.update({
        where: { userId },
        data: { analysisConsentWithdrawn: new Date() },
      });
      await expect(svc.result(userId, row.id, partner)).rejects.toThrow();
      expect((await svc.load(userId, 7, partner)).analysis).toBeNull();
      await expect(analysisConsent(db, userId, false)).rejects.toThrow();
      await db.healthProfile.update({
        where: { userId },
        data: { analysisConsentWithdrawn: null },
      });
    });
    it("restores a consumed credit exactly once under repeated failure handling", async () => {
      const row = await db.memberHealthAnalysis.findFirstOrThrow({
        where: { userId, consentBypass: false },
      });
      await Promise.all(
        Array.from({ length: 3 }, () =>
          db.$transaction(async (tx) => {
            await lockReportCredits(tx, userId);
            await restoreAnalysisCredit(tx, userId, row.id);
          }),
        ),
      );
      expect(
        await db.reportCreditLedger.count({
          where: { idempotencyKey: `member-analysis-restore:${row.id}` },
        }),
      ).toBe(1);
    });
    it("prevents stale data submissions and transaction failure leaves no task or debit", async () => {
      const before = await db.memberHealthAnalysis.count({ where: { userId } });
      await expect(
        svc.generate(
          userId,
          { days: 7, inputDigest: "0".repeat(64), requestKey: randomUUID() },
          partner,
        ),
      ).rejects.toThrow("更新");
      expect(await db.memberHealthAnalysis.count({ where: { userId } })).toBe(
        before,
      );
    });
    it("allows audited super-admin bypass but never grants it to partners", async () => {
      await db.healthProfile.update({
        where: { userId },
        data: { analysisConsentWithdrawn: new Date() },
      });
      const screen = await svc.load(userId, 7, admin);
      const r = await svc.generate(
        userId,
        { days: 7, inputDigest: screen.dataDigest, requestKey: randomUUID() },
        admin,
      );
      expect(
        await db.reportCreditLedger.count({
          where: { memberHealthAnalysisId: r.id },
        }),
      ).toBe(0);
      await expect(svc.result(userId, r.id, partner)).rejects.toThrow();
      await db.healthProfile.update({
        where: { userId },
        data: { analysisConsentWithdrawn: null },
      });
    });
    it("allows only super-admin to publish; published rules are immutable and version changes invalidate analysis", async () => {
      const before = await svc.load(userId, 7, admin);
      await expect(svc.saveRules({}, auditor)).rejects.toThrow();
      const ruleset = draftRules();
      ruleset.items = ruleset.items.slice(0, 1).map((i) => ({
        ...i,
        bands: [{ min: null, max: null, score: 80 }],
        basis: "ONLY SYNTHETIC QA; not a production health rule",
        referenceUrl: "https://example.org/qa",
      }));
      const saved = await svc.saveRules({ rules: ruleset }, admin);
      rules.push(saved.id);
      const sample = await svc.preview(saved.id, { sample: "adult_sleep", days: 7 }, admin);
      expect(sample.score.items[0]).toMatchObject({ value: 72, count: 3, score: 80 });
      await expect(svc.preview(saved.id, { sample: "adult_sleep", days: 7 }, auditor)).rejects.toThrow();
      await expect(svc.preview(saved.id, { sample: "adult_sleep", memberId: userId }, admin)).rejects.toThrow("请选择");
      await svc.publish(
        saved.id,
        { reviewed: true, expectedUpdatedAt: saved.updatedAt.toISOString() },
        admin,
      );
      await expect(
        svc.saveRules({ id: saved.id, rules: ruleset }, admin),
      ).rejects.toThrow("不可修改");
      const current = await svc.load(userId, 7, admin);
      expect(current.score.total).toBe(80);
      expect(current.dataDigest).not.toBe(before.dataDigest);
      expect(current.analysisStale).toBe(true);
      await db.healthScoreRuleVersion.update({
        where: { id: saved.id },
        data: { status: "ARCHIVED" },
      });
    });
    it("checks feature state on every request and does not delete historical data when disabled", async () => {
      await svc.settings({ enabled: false }, admin);
      await expect(svc.load(userId, 7, admin)).rejects.toThrow("尚未开放");
      expect(await db.healthRecord.count({ where: { userId } })).toBe(95);
      await svc.settings({ enabled: true }, admin);
    });
    it("records manual references idempotently without changing original measurements, and includes them in analysis", async () => {
      const rawBefore = await db.healthRecord.findMany({
        where: { userId },
        orderBy: { id: "asc" },
      });
      const before = await svc.load(userId, 7, admin);
      const input = {
        metric: "BLOOD_GLUCOSE",
        measuredAt: new Date(Date.now() - 3600000).toISOString(),
        unit: "mmol/L",
        values: { value: 5.8 },
        method: "GLUCOSE_METER",
        context: "FASTING",
        requestKey: randomUUID(),
      };
      const saved = await Promise.all([
        svc.saveReference(userId, input, partner),
        svc.saveReference(userId, input, partner),
      ]);
      expect(saved[0]!.id).toBe(saved[1]!.id);
      expect(
        await db.healthRecord.findMany({
          where: { userId },
          orderBy: { id: "asc" },
        }),
      ).toEqual(rawBefore);
      const after = await svc.load(userId, 7, admin);
      expect(after.dataDigest).not.toBe(before.dataDigest);
      expect(after.series.find((s) => s.kind === "reference")?.average).toBe(
        5.8,
      );
      expect(
        after.series.find((s) => s.key === "blood_glucose")?.eligibleCount || 0,
      ).toBe(0);
      await expect(
        svc.saveReference(userId, { ...input, values: { value: 7 } }, partner),
      ).rejects.toThrow("请求已处理");
      await expect(
        svc.saveReference(otherId, input, partner),
      ).rejects.toThrow();
    });
    it("rechecks access to reference history, writes and revision polling after ownership changes", async () => {
      await db.user.update({
        where: { id: userId },
        data: { partnerId: otherPartnerId },
      });
      try {
        await expect(
          svc.references(userId, undefined, partner),
        ).rejects.toThrow();
        await expect(svc.updates(userId, 7, partner)).rejects.toThrow();
        await expect(
          svc.saveReference(
            userId,
            {
              metric: "BLOOD_PRESSURE",
              measuredAt: new Date(Date.now() - 1000).toISOString(),
              unit: "mmHg",
              values: { systolic: 120, diastolic: 80 },
              method: "BLOOD_PRESSURE_MONITOR",
              context: "RESTING",
              requestKey: randomUUID(),
            },
            partner,
          ),
        ).rejects.toThrow();
      } finally {
        await db.user.update({ where: { id: userId }, data: { partnerId } });
      }
      await expect(
        svc.references(userId, undefined, { type: "ADMIN", id: opsId }),
      ).rejects.toThrow();
    });
    it("retains withdrawn reference history and updates the digest without rewriting AI snapshots", async () => {
      const row = (await svc.references(userId, undefined, admin)).items[0]!;
      const before = await svc.load(userId, 7, admin),
        revision = await svc.updates(userId, 7, admin);
      await expect(
        svc.voidReference(
          otherId,
          row.id,
          { reason: "错误输入需要撤销" },
          admin,
        ),
      ).rejects.toThrow();
      const result = await svc.voidReference(
        userId,
        row.id,
        { reason: "本地合成验收撤销" },
        admin,
      );
      expect(result.voidedAt).not.toBeNull();
      await svc.voidReference(
        userId,
        row.id,
        { reason: "重复提交不得覆盖" },
        admin,
      );
      expect(
        (await svc.references(userId, undefined, admin)).items[0]!.voidReason,
      ).toBe("本地合成验收撤销");
      const after = await svc.load(userId, 7, admin);
      expect(after.series.some((s) => s.kind === "reference")).toBe(false);
      expect(after.dataDigest).not.toBe(before.dataDigest);
      expect(await svc.updates(userId, 7, admin)).not.toEqual(revision);
      expect(
        await db.auditLog.count({
          where: { action: "MEMBER_HEALTH_REFERENCE_VOID", entityId: userId },
        }),
      ).toBe(1);
    });

    it("persists uric acid and lipid panels, revises the metabolic hotspot and preserves raw data", async () => {
      const rawBefore = await db.healthRecord.findMany({
        where: { userId },
        orderBy: { id: "asc" },
      });
      const before = await svc.load(userId, 7, admin);
      const rev = await svc.updates(userId, 7, partner);
      for (const patch of [
        { metric: "URIC_ACID", unit: "μmol/L", values: { value: 360 } },
        {
          metric: "BLOOD_LIPIDS",
          unit: "mmol/L",
          values: {
            totalCholesterol: 4.5,
            triglycerides: 1.2,
            hdl: 1.3,
            ldl: 2.5,
          },
        },
      ]) {
        await svc.saveReference(
          userId,
          {
            ...patch,
            method: "LAB_REPORT",
            context: "FASTING",
            measuredAt: new Date(Date.now() - 1000).toISOString(),
            requestKey: randomUUID(),
          },
          partner,
        );
      }
      const after = await svc.load(userId, 7, partner);
      expect(after.series.filter((s) => s.kind === "reference")).toHaveLength(
        5,
      );
      expect(
        after.series
          .filter((s) => s.kind === "reference")
          .every((s) => s.group === "metabolic" && s.eligibleCount === 0),
      ).toBe(true);
      expect(after.eligibleRecordCount).toBe(before.eligibleRecordCount);
      expect(after.dataDigest).not.toBe(before.dataDigest);
      expect(await svc.updates(userId, 7, partner)).not.toEqual(rev);
      expect(
        await db.healthRecord.findMany({
          where: { userId },
          orderBy: { id: "asc" },
        }),
      ).toEqual(rawBefore);
      const history = (await svc.references(userId, undefined, partner)).items;
      expect(
        history.some(
          (r) => r.metric === "BLOOD_LIPIDS" && r.values.hdl === 1.3,
        ),
      ).toBe(true);
    });
    it("includes every new upload in regional updates without promoting unknown-quality records into scores", async () => {
      const before = await svc.updates(userId, 7, admin),
        facts = await svc.load(userId, 7, admin),
        prefix = "regional-upload-" + randomUUID();
      const records = [
        { metric: "HEART_RATE", unit: "bpm", values: { bpm: 74 } },
        { metric: "ECG", unit: null, values: {} },
        { metric: "BLOOD_OXYGEN", unit: "%", values: { percent: 98 } },
        { metric: "STEPS", unit: "steps", values: { steps: 42 } },
        { metric: "BODY_COMPOSITION", unit: "%", values: { bodyFat: 20 } },
        { metric: "BLOOD_COMPOSITION", unit: null, values: {} },
      ] as const;
      try {
        await db.healthRecord.createMany({
          data: records.map((r, i) => ({
            ...r,
            userId,
            clientRecordId: prefix + i,
            observedAt: new Date(Date.now() - 1000),
            timezoneOffsetMinutes: 480,
            quality: "UNKNOWN",
            sourcePlatform: "qa",
            sourceOrigin: "app_measurement",
            sourceModel: "SYNTHETIC",
            sourceMetadata: { timeBasis: "sdk" },
          })),
        });
        const after = await svc.updates(userId, 7, admin);
        expect(
          after.groups.find((g) => g.group === "oxygen")?.measurements,
        ).toEqual([
          expect.objectContaining({
            metric: "BLOOD_OXYGEN",
            kind: "device",
            values: [expect.objectContaining({ value: 98, unit: "%" })],
          }),
        ]);
        expect(
          after.groups.find((g) => g.group === "cardiovascular")?.measurements,
        ).toContainEqual(
          expect.objectContaining({
            metric: "HEART_RATE",
            values: [expect.objectContaining({ value: 74, unit: "次/分" })],
          }),
        );
        for (const [group, added] of [
          ["cardiovascular", 2],
          ["oxygen", 1],
          ["activity", 1],
          ["metabolic", 2],
        ] as const)
          expect(after.groups.find((g) => g.group === group)?.count).toBe(
            (before.groups.find((g) => g.group === group)?.count || 0) + added,
          );
        expect((await svc.load(userId, 7, admin)).eligibleRecordCount).toBe(
          facts.eligibleRecordCount,
        );
      } finally {
        await db.healthRecord.deleteMany({
          where: { userId, clientRecordId: { startsWith: prefix } },
        });
      }
    });
    it("returns the latest upload's own value even if the measurement is historical, with member isolation", async () => {
      const prefix = "historical-value-" + randomUUID();
      const common = {
        metric: "HEART_RATE" as const,
        unit: "bpm",
        timezoneOffsetMinutes: 480,
        quality: "UNKNOWN" as const,
        sourcePlatform: "qa",
      };
      try {
        await db.healthRecord.createMany({
          data: [
            {
              ...common,
              userId,
              clientRecordId: prefix + "recent",
              observedAt: new Date(),
              updatedAt: new Date(Date.now() - 10000),
              values: { bpm: 76 },
            },
            {
              ...common,
              userId,
              clientRecordId: prefix + "historical",
              observedAt: new Date(Date.now() - 86400000),
              values: { bpm: 83 },
            },
            {
              ...common,
              userId: otherId,
              clientRecordId: prefix + "other",
              observedAt: new Date(),
              values: { bpm: 99 },
            },
          ],
        });
        const result = await svc.updates(userId, 7, admin);
        const uploaded = result.groups
          .find((g) => g.group === "cardiovascular")!
          .measurements!.find((m) => m.metric === "HEART_RATE")!;
        expect(uploaded.values).toEqual([
          expect.objectContaining({ value: 83, unit: "次/分" }),
        ]);
        expect(Date.parse(uploaded.measuredAt)).toBeLessThan(Date.now() - 3600000);
        expect(uploaded.revision).toHaveLength(64);
      } finally {
        await db.healthRecord.deleteMany({
          where: { clientRecordId: { startsWith: prefix } },
        });
      }
    });
    it("detects updated old measurements and rejects reference writes during maintenance", async () => {
      const before = await svc.updates(userId, 90, admin);
      const oldest = await db.healthRecord.findFirstOrThrow({
        where: {
          userId,
          observedAt: { gte: new Date(Date.now() - 88 * 86400000) },
        },
        orderBy: { observedAt: "asc" },
      });
      await db.healthRecord.update({
        where: { id: oldest.id },
        data: { updatedAt: new Date(Date.now() + 1000) },
      });
      expect(await svc.updates(userId, 90, admin)).not.toEqual(before);
      vi.stubEnv("BUSINESS_WRITES_PAUSED", "true");
      try {
        await expect(svc.saveReference(userId, {}, admin)).rejects.toThrow(
          "暂停",
        );
      } finally {
        vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
      }
    });
    describe("cardiovascular assessment and reports", () => {
      const questions = { smoking: false, diabetes: false, treated: false, priorCvd: false };
      const self: ScreenActor = { type: "MEMBER", id: userId };
      beforeAll(async () => {
        await db.appSetting.create({ data: { key: CARDIOVASCULAR_SETTING, value: { enabled: true } } });
      });

      it("controls the report without changing the main screen, and requires an authorized China-site write", async () => {
        const input = { enabled: false };
        await expect(svc.cardiovascularSettings(input, auditor)).rejects.toMatchObject({ status: 403 });
        vi.stubEnv("BUSINESS_WRITES_PAUSED", "true");
        try {
          await expect(svc.cardiovascularSettings(input, admin)).rejects.toMatchObject({ status: 409 });
        } finally {
          vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
        }
        vi.stubEnv("DEPLOYMENT_SITE", "us");
        try {
          expect((await svc.rules(admin)).cardiovascularEnabled).toBeNull();
          await expect(svc.cardiovascularSettings(input, admin)).rejects.toMatchObject({ status: 404 });
        } finally {
          vi.stubEnv("DEPLOYMENT_SITE", "cn");
        }
        await svc.cardiovascularSettings(input, admin, "cardiovascular-setting-test");
        expect(await svc.rules(auditor)).toMatchObject({ enabled: true, cardiovascularEnabled: false });
        expect(await db.auditLog.count({
          where: { requestId: "cardiovascular-setting-test", action: "MEMBER_CARDIOVASCULAR_SETTING_CHANGED" },
        })).toBe(1);
        await svc.cardiovascularSettings({ enabled: true }, admin);
        expect((await svc.rules(admin)).cardiovascularEnabled).toBe(true);
        expect((await db.appSetting.findUnique({ where: { key: CARDIOVASCULAR_SETTING } }))?.public).toBe(false);
      });

      it("requires risk inputs, allows trend-only analysis and applies profile permissions and revisions", async () => {
        const trends = await svc.cardiovascularRiskAge(userId, { days: "30" }, partner);
        expect(trends.risk.status).toBe("NEEDS_INPUT");
        expect(trends.availability.canGenerate).toBe(true);
        expect(trends.risk.riskAge).toBeNull();
        await db.healthRecord.createMany({
          data: [0, 1, 2].map((offset) => ({
            userId: otherId, clientRecordId: randomUUID(), metric: "HEART_RATE",
            observedAt: new Date(Date.now() - offset * 86400000), timezoneOffsetMinutes: 480,
            values: { bpm: 74 }, unit: "bpm", quality: "VALID",
            sourcePlatform: "android", sourceOrigin: "watch_history", sourceModel: "合成戒指",
            sourceMetadata: { provenance: { timeBasis: "sdk" } },
          })),
        });
        expect((await svc.cardiovascularRiskAge(otherId, {}, admin)).availability.canGenerate).toBe(true);
        await expect(svc.cardiovascularProfile(otherId, partner)).rejects.toMatchObject({ status: 403 });
        await expect(svc.cardiovascularRiskAge(otherId, {}, self)).rejects.toMatchObject({ status: 403 });
        await expect(svc.cardiovascularProfile(userId, { type: "ADMIN", id: opsId })).rejects.toMatchObject({ status: 403 });
        const profile = await svc.cardiovascularProfile(userId, self);
        expect(profile.answers.priorCvd).toBeNull();
        const body = { answers: questions, expectedRevision: profile.revision };
        await expect(svc.saveCardiovascularProfile(userId, body, partner)).rejects.toMatchObject({ status: 403 });
        await expect(svc.saveCardiovascularProfile(userId, body, auditor)).rejects.toMatchObject({ status: 403 });
        expect((await svc.saveCardiovascularProfile(userId, body, self)).answers).toEqual(questions);
        await expect(svc.saveCardiovascularProfile(userId, {
          ...body, answers: { ...questions, smoking: true },
        }, admin)).rejects.toMatchObject({ status: 409 });
      });

      it("selects eligible static readings across periods and excludes revoked, unsupported or unrelated devices", async () => {
        await db.user.update({ where: { id: userId }, data: { heightCm: 170 } });
        const day = new Date(Date.now() - 60 * 60_000);
        const manual = await svc.saveReference(userId, {
          metric: "BLOOD_PRESSURE", unit: "mmHg", measuredAt: day.toISOString(),
          method: "BLOOD_PRESSURE_MONITOR", context: "RESTING",
          values: { systolic: 135, diastolic: 80 }, requestKey: randomUUID(),
        }, self);
        const at = new Date(Date.now() - 1000);
        const binding = await db.deviceBinding.create({
          data: {
            userId, model: "U19S", vendor: "Urion", displayName: "合成袖带设备",
            hardwareKey: "qa-" + randomUUID(), boundAt: new Date(+at - 86400000),
            capabilities: ["manual:blood_pressure"],
          },
        });
        const watch = await db.healthRecord.create({
          data: {
            userId, clientRecordId: randomUUID(), metric: "BLOOD_PRESSURE",
            observedAt: at, timezoneOffsetMinutes: 480,
            unit: "mmHg", values: { systolic: 133, diastolic: 80 },
            sourcePlatform: "android", sourceRawVersion: 1, sourceOrigin: "app_measurement",
            sourceMeasurementSource: "wearable", sourceDeviceKey: binding.hardwareKey,
            deviceBindingId: binding.id, sourceModel: "U19S", quality: "VALID",
          },
        });
        await db.healthRecord.create({
          data: {
            userId, clientRecordId: randomUUID(), metric: "BLOOD_PRESSURE",
            observedAt: at, timezoneOffsetMinutes: 480,
            unit: "mmHg", values: { systolic: 180, diastolic: 100 },
            sourcePlatform: "android", sourceRawVersion: 1, sourceOrigin: "app_measurement",
            sourceMeasurementSource: "wearable", sourceDeviceKey: "unmatched",
            sourceModel: "U19S", quality: "VALID",
          },
        });
        const unconfirmed = await svc.cardiovascularRiskAge(userId, {}, admin);
        expect(unconfirmed.risk.issues).toContain("resting_confirmation");
        expect(unconfirmed.pressureOptions.some((p) => p.systolic === 180)).toBe(false);
        const confirmed = await svc.cardiovascularRiskAge(userId, {
          days: "7", pressureKey: "watch:" + watch.id, restingConfirmed: "true",
        }, admin);
        expect(confirmed.risk).toMatchObject({ status: "READY", pressure: { source: "cuff_watch", systolic: 133 } });
        const manualQuery = { pressureKey: "reference:" + manual.id };
        const seven = await svc.cardiovascularRiskAge(userId, { ...manualQuery, days: "7" }, admin);
        const ninety = await svc.cardiovascularRiskAge(userId, { ...manualQuery, days: "90" }, admin);
        expect(seven.risk).toEqual(ninety.risk);
        expect(seven.inputDigest).not.toBe(ninety.inputDigest);
        await svc.voidReference(userId, manual.id, { reason: "合成验收撤销记录" }, self);
        expect((await svc.cardiovascularRiskAge(userId, manualQuery, admin)).risk.issues).toContain("pressure_unavailable");
      });

      it("reuses jobs under a shared credit lock, retains snapshots and protects current authorization", async () => {
        const view = await svc.cardiovascularRiskAge(userId, { days: "7" }, partner);
        const makeRequest = () => ({ days: 7, inputDigest: view.inputDigest, requestKey: randomUUID() });
        const results = await Promise.all(Array.from({ length: 4 }, () =>
          svc.generateCardiovascular(userId, makeRequest(), partner)));
        const reportId = results[0]!.id;
        expect(new Set(results.map((result) => result.id)).size).toBe(1);
        expect(await db.reportCreditLedger.count({ where: { memberHealthAnalysisId: reportId, type: "CONSUME" } })).toBe(1);
        expect(await db.outboxEvent.count({ where: { aggregateId: reportId } })).toBe(1);
        expect((await svc.load(userId, 7, partner)).analysis?.id).not.toBe(reportId);
        await expect(svc.result(userId, reportId, partner)).rejects.toMatchObject({ status: 404 });

        const before = await svc.cardiovascularProfile(userId, self);
        await svc.saveCardiovascularProfile(userId, { answers: { ...questions, priorCvd: true }, expectedRevision: before.revision }, self);
        const stale = await svc.cardiovascularRiskAge(userId, {}, partner);
        expect(stale).toMatchObject({ risk: { status: "NOT_APPLICABLE" }, reportStale: true });
        expect(stale.report?.risk).toEqual(view.risk);
        await expect(svc.generateCardiovascular(userId, makeRequest(), partner)).rejects.toMatchObject({ status: 409 });

        await db.user.update({ where: { id: userId }, data: { partnerId: otherPartnerId } });
        try {
          await expect(svc.cardiovascularReport(userId, reportId, partner)).rejects.toMatchObject({ status: 403 });
        } finally {
          await db.user.update({ where: { id: userId }, data: { partnerId } });
        }
        await db.healthProfile.update({ where: { userId }, data: { analysisConsentWithdrawn: new Date() } });
        try {
          expect((await svc.cardiovascularRiskAge(userId, {}, partner)).report).toBeNull();
          await expect(svc.cardiovascularReport(userId, reportId, partner)).rejects.toMatchObject({ status: 403 });
        } finally {
          await db.healthProfile.update({ where: { userId }, data: { analysisConsentWithdrawn: null } });
        }
        await db.appSetting.update({ where: { key: CARDIOVASCULAR_SETTING }, data: { value: { enabled: false } } });
        await expect(svc.cardiovascularRiskAge(userId, {}, partner)).rejects.toMatchObject({ status: 404 });
        expect((await svc.load(userId, 7, partner)).cardiovascularEnabled).toBe(false);
      });

      it("isolates native-app consent, scope and idempotent debit from the existing screen", async () => {
        await db.appSetting.update({ where: { key: CARDIOVASCULAR_SETTING }, data: { value: { enabled: true } } });
        await db.appSetting.upsert({ where: { key: "cn_app_display" }, create: { key: "cn_app_display", public: true, value: { cardiovascularEnabled: true, cardiovascularAiEnabled: true, hideAi: true } }, update: { public: true, value: { cardiovascularEnabled: true, cardiovascularAiEnabled: true, hideAi: true } } });
        await db.appSetting.upsert({ where: { key: "cn_health_display" }, create: { key: "cn_health_display", public: true, value: { schemaVersion: 1, metrics: { heart_rate: true, hrv: true, blood_oxygen: true, body_temperature: true, stress: true } } }, update: {} });
        const settingsAdmin = new AdminService(db as PrismaService, {} as IntegrationSecretsService);
        await settingsAdmin.updateSetting("cn_app_display", {value:{hideAi:false}});
        expect((await db.appSetting.findUniqueOrThrow({where:{key:"cn_app_display"}})).value).toMatchObject({cardiovascularEnabled:true,cardiovascularAiEnabled:true});
        await settingsAdmin.updateSetting("cn_app_display", {value:{hideAi:true}});
        const controller = new CnCardiovascularController(svc, db as PrismaService, new RingExperienceService(db as PrismaService), {} as never), user = { id: userId } as never, request = { requestId: "cn-native-synthetic" } as never;
        const generic = await db.healthProfile.findUnique({ where: { userId } });
        const type = "saydian_cn_cardiovascular_analysis";
        await db.globalLegalDocument.create({ data: { documentType: type, version: tag+"-cn", locale: "zh-Hans", title: "Synthetic CN notice", contentHtml: "<p>Only isolated test</p>", reviewed: true, active: true, publishedAt: new Date() } });
        expect((await controller.consent(user)).granted).toBe(false);
        await expect(controller.saveConsent(user, { granted: true, version: "obsolete" })).rejects.toMatchObject({ status: 409 });
        await controller.saveConsent(user, { granted: true, version: tag+"-cn" });
        expect((await controller.consent(user)).granted).toBe(true);
        expect(await db.healthProfile.findUnique({ where: { userId } })).toEqual(generic);
        const view = await controller.risk(user, { days: "7" }, request);
        const sharedCredits = await db.$transaction(tx => availableAnalysisCredits(tx, userId));
        expect(view.availability.credits).toBe(sharedCredits + 10);
        expect(view.availability.canGenerate).toBe(true);
        const body = { days: 7, inputDigest: view.inputDigest, requestKey: randomUUID() };
        const results = await Promise.all([controller.generate(user, body, request),controller.generate(user, body, request)]);
        expect(results[0].id).toBe(results[1].id);
        expect((await db.memberHealthAnalysis.findUnique({ where: { id: results[0].id } }))?.sourceProduct).toBe("saydian-app-cn");
        expect(await db.reportCreditLedger.count({ where: { memberHealthAnalysisId: results[0].id, type: "CONSUME" } })).toBe(0);
        expect((await controller.risk(user, { days: "7" }, request)).availability.credits).toBe(sharedCredits + 9);
        await db.memberHealthAnalysis.update({where: {id: results[0].id}, data: {status: "FAILED"}});
        expect((await controller.risk(user, { days: "7" }, request)).availability.credits).toBe(sharedCredits + 10);
        // Previously completed trial reports still count after consent withdrawal.
        const trialIds = Array.from({length: 10}, () => randomUUID());
        const template = await db.memberHealthAnalysis.findUniqueOrThrow({where: {id: results[0].id}});
        await db.memberHealthAnalysis.createMany({data: trialIds.map(id => ({
          id, userId, kind: template.kind, sourceProduct: template.sourceProduct,
          actorType: template.actorType, actorId: template.actorId, consentSnapshot: template.consentSnapshot,
          usedCnCardioTrial: true, requestKey: randomUUID(), inputDigest: template.inputDigest,
          windowDays: 7, period: {}, facts: {}, evidenceIndex: [], scoreSnapshot: {},
          templateVersion: template.templateVersion, status: "REVOKED", generatedAt: new Date(),
        }))});
        try {
          expect((await controller.risk(user, {days: "7"}, request)).availability.credits).toBe(sharedCredits);
          const paid = await controller.generate(user, {...body, requestKey: randomUUID()}, request);
          expect(await db.reportCreditLedger.count({where: {memberHealthAnalysisId: paid.id, type: "CONSUME"}})).toBe(1);
        } finally {
          await db.memberHealthAnalysis.deleteMany({where: {id: {in: trialIds}}});
        }
        await expect(controller.report({ id: otherId } as never, results[0].id, request)).rejects.toMatchObject({ status: 403 });
        const history = await controller.history(user, undefined as never);
        expect(history.items.some(item=>item.id===results[0].id)).toBe(true);
        expect(history.items.every(item=>!("content" in item))).toBe(true);
        await controller.saveConsent(user, { granted: false });
        await expect(controller.report(user, results[0].id, request)).rejects.toMatchObject({ status: 403 });
        expect(await db.healthProfile.findUnique({ where: { userId } })).toEqual(generic);
        await db.appSetting.update({ where: { key: "cn_app_display" }, data: { value: { cardiovascularEnabled: true, cardiovascularAiEnabled: false, hideAi: true } } });
        expect((await controller.risk(user, {}, request)).report).toBeNull();
        await expect(controller.generate(user, body, request)).rejects.toMatchObject({ status: 404 });
        await db.appSetting.update({ where: { key: "cn_app_display" }, data: { value: { cardiovascularEnabled: false, hideAi: false } } });
        expect(await controller.status()).toEqual({enabled:false,aiEnabled:false});
        expect((await svc.load(userId,7,admin)).cardiovascularEnabled).toBe(true);
      });

      it("uses the app notice language through the authenticated profile and cardiovascular queue", async () => {
        const member = await db.user.create({
          data: {
            locale: "en",
            nickname: "Synthetic language regression",
            weightKg: 70,
            gender: "MALE",
            birthday: new Date("1980-01-01"),
            healthProfile: {
              create: {
                timezone: "Asia/Shanghai",
                screenName: "Synthetic member",
              },
            },
          },
        });
        const actor = { type: "MEMBER" as const, id: member.id };
        const jti = randomUUID();
        const session = await db.userSession.create({
          data: {
            userId: member.id,
            accessJti: jti,
            refreshTokenHash: randomUUID(),
            expiresAt: new Date(Date.now() + 3600_000),
          },
        });
        await db.healthRecord.createMany({
          data: [1, 2, 3].map((day) => ({
            userId: member.id,
            clientRecordId: randomUUID(),
            metric: "HEART_RATE",
            observedAt: new Date(Date.now() - day * 86400_000),
            timezoneOffsetMinutes: 480,
            values: { bpm: 70 },
            unit: "bpm",
            quality: "VALID",
            sourcePlatform: "qa",
            sourceOrigin: "watch_history",
            sourceModel: "SYNTHETIC",
            sourceMetadata: { timeBasis: "sdk" },
          })),
        });
        const creditId = randomUUID();
        await db.reportCreditLedger.create({
          data: {
            userId: member.id,
            type: "ADMIN_ADJUSTMENT",
            delta: 1,
            balanceAfter: 1,
            sourceType: "qa",
            sourceId: creditId,
            idempotencyKey: creditId,
          },
        });
        Reflect.defineMetadata(
          "design:paramtypes",
          [PrismaService],
          UserAuthGuard,
        );
        Reflect.defineMetadata(
          "design:paramtypes",
          [HealthReportsService, SleepReportsService],
          HealthReportsController,
        );
        const reports = new HealthReportsService(db as PrismaService);
        @Module({
          controllers: [HealthReportsController],
          providers: [
            UserAuthGuard,
            { provide: PrismaService, useValue: db },
            { provide: HealthReportsService, useValue: reports },
            { provide: SleepReportsService, useValue: {} },
          ],
        })
        class AppNoticeFixture {}
        const app = await NestFactory.create(AppNoticeFixture, {
          logger: false,
        });
        const legalKey = {
          documentType: "health_ai_analysis",
          version: tag,
          locale: "zh-Hans",
        };
        let jobId: string | undefined;
        try {
          await app.listen(0, "127.0.0.1");
          const port = (app.getHttpServer().address() as { port: number }).port;
          const root = `http://127.0.0.1:${port}/api/saydian-app/v2/health/profile`;
          const token = sign(
            { sub: member.id, sid: session.id, jti, typ: "access" },
            process.env.ACCESS_TOKEN_SECRET!,
            {
              issuer: authIssuer(),
              audience: authAudience(),
              expiresIn: "1h",
            },
          );
          const headers = {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Accept-Language": "zh-Hans",
          };
          const english = await fetch(root, {
            headers: { ...headers, "Accept-Language": "en" },
          });
          expect(english.status).toBe(200);
          expect((await english.json()).analysisConsent).toMatchObject({
            document: null,
            granted: false,
          });
          const chinese = await fetch(root, { headers });
          expect(chinese.status).toBe(200);
          expect((await chinese.json()).analysisConsent).toMatchObject({
            document: {
              version: tag,
              locale: "zh-Hans",
              path: expect.stringContaining("locale=zh-Hans"),
            },
            granted: false,
          });
          const before = await svc.cardiovascularRiskAge(
            member.id,
            { days: "7" },
            actor,
          );
          expect(before.availability).toMatchObject({
            canGenerate: false,
            credits: 1,
          });
          const decide = (body: object) =>
            fetch(`${root}/analysis-consent`, {
              method: "POST",
              headers,
              body: JSON.stringify(body),
            });
          expect(
            (await decide({ granted: true, version: "obsolete" })).status,
          ).toBe(409);
          expect((await decide({ granted: true, version: tag })).status).toBe(
            201,
          );
          expect(
            await db.consentRecord.findFirst({ where: { userId: member.id } }),
          ).toMatchObject({
            source: "app_health_report:zh-Hans",
            version: tag,
          });
          expect(await reports.eligibility(member.id)).toMatchObject({
            consentRequired: false,
          });
          const after = await svc.cardiovascularRiskAge(
            member.id,
            { days: "7" },
            actor,
          );
          expect(after.availability).toMatchObject({
            canGenerate: true,
            credits: 1,
            reasons: [],
          });
          const job = await svc.generateCardiovascular(
            member.id,
            {
              days: 7,
              inputDigest: after.inputDigest,
              requestKey: randomUUID(),
            },
            actor,
          );
          jobId = job.id;
          expect(
            await db.outboxEvent.count({ where: { aggregateId: job.id } }),
          ).toBe(1);
          expect(
            await db.reportCreditLedger.count({
              where: { memberHealthAnalysisId: job.id, type: "CONSUME" },
            }),
          ).toBe(1);
          const legalWhere = { documentType_version_locale: legalKey };
          await db.globalLegalDocument.update({
            where: legalWhere,
            data: { reviewed: false },
          });
          expect(await reports.eligibility(member.id)).toMatchObject({
            consentRequired: true,
          });
          await db.globalLegalDocument.update({
            where: legalWhere,
            data: { reviewed: true },
          });
          expect((await decide({ granted: false })).status).toBe(201);
          expect(await reports.eligibility(member.id)).toMatchObject({
            consentRequired: true,
          });
        } finally {
          await app.close();
          await db.globalLegalDocument.update({
            where: { documentType_version_locale: legalKey },
            data: { reviewed: true },
          });
          if (jobId)
            await db.outboxEvent.deleteMany({ where: { aggregateId: jobId } });
          await db.user.delete({ where: { id: member.id } });
        }
      });

      it("serves native self routes through a real member JWT without exposing administrator or foreign-member access", async () => {
        // Vitest/esbuild does not emit tsc's constructor metadata. Register the
        // actual dependencies so this fixture runs the real guard and controller.
        Reflect.defineMetadata("design:paramtypes", [PrismaService], UserAuthGuard);
        Reflect.defineMetadata("design:paramtypes", [HealthScreenService, PrismaService, RingExperienceService], CnCardiovascularController);
        @Module({ controllers:[CnCardiovascularController], providers:[UserAuthGuard,{provide:PrismaService,useValue:db},{provide:HealthScreenService,useValue:svc},{provide:RingExperienceService,useValue:new RingExperienceService(db as PrismaService)}] })
        class NativeHttpFixture {}
        const app = await NestFactory.create(NativeHttpFixture,{logger:false});
        const jti=randomUUID();
        const session=await db.userSession.create({data:{userId,accessJti:jti,refreshTokenHash:randomUUID(),expiresAt:new Date(Date.now()+3600000)}});
        try {
          await app.listen(0,"127.0.0.1");
          const port=(app.getHttpServer().address() as {port:number}).port;
          const root=`http://127.0.0.1:${port}/api/saydian-app/v2/health/cardiovascular-cn`;
          expect((await fetch(root+"/status")).status).toBe(401);
          const token=sign({sub:userId,sid:session.id,jti,typ:"access"},process.env.ACCESS_TOKEN_SECRET!,{issuer:authIssuer(),audience:authAudience(),expiresIn:"1h"});
          const headers={Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
          expect((await fetch(root+"/status",{headers})).status).toBe(200);
          const consent=await fetch(root+"/consent",{headers});expect(consent.status).toBe(200);
          const revoke=await fetch(root+"/consent",{method:"POST",headers,body:JSON.stringify({granted:false,version:"",userId:otherId})});expect(revoke.status).toBe(201);
          expect((await fetch(root+"/admin",{headers})).status).toBe(404);
          await db.userSession.update({where:{id:session.id},data:{revokedAt:new Date()}});
          expect((await fetch(root+"/status",{headers})).status).toBe(401);
        } finally { await app.close();await db.userSession.delete({where:{id:session.id}}); }
      });

      it("keeps CN verified cardiovascular sharing in its product and independent AI policy", async () => {
        vi.stubEnv("DEPLOYMENT_SITE", "cn");
        vi.stubEnv("SAY_RING_SHARING_ENABLED", "true");
        const member = { type: "MEMBER" as const, id: otherId };
        await svc.cardiovascularSettings({ enabled: true }, admin);
        await db.appSetting.upsert({where:{key:"cn_app_display"},create:{key:"cn_app_display",public:true,value:{cardiovascularEnabled:true,cardiovascularAiEnabled:false,hideAi:true}},update:{public:true,value:{cardiovascularEnabled:true,cardiovascularAiEnabled:false,hideAi:true}}});
        await db.user.update({where:{id:otherId},data:{heightCm:170}});
        await svc.saveCardiovascularProfile(otherId,{answers:questions,expectedRevision:(await svc.cardiovascularProfile(otherId,member)).revision},member);
        const pressure = await svc.saveReference(otherId,{metric:"BLOOD_PRESSURE",method:"BLOOD_PRESSURE_MONITOR",context:"RESTING",unit:"mmHg",measuredAt:new Date().toISOString(),values:{systolic:120,diastolic:80},requestKey:randomUUID()},member);
        const ring = new RingExperienceService(db as PrismaService);
        const controller = new CnCardiovascularController(svc,db as PrismaService,ring,{} as never);
        const identity={id:otherId} as never, request={requestId:"cn-share-database"} as never;
        const view = await controller.risk(identity,{days:"7",pressureKey:"reference:"+pressure.id},request);
        expect(view.risk.status).toBe("READY");
        expect(view.trends?.period.days).toBe(7);
        expect(view.shareCard).toMatchObject({age:expect.anything(),insight:null});
        const token=Buffer.alloc(32,0x73).toString("base64url");
        const payload={days:7,pressureKey:"reference:"+pressure.id,inputDigest:view.inputDigest,reportId:null,token,note:"一起记录"};
        try {
          const [a,b]=await Promise.all([controller.share(identity,request,payload),controller.share(identity,request,payload)]);
          expect(a.id).toBe(b.id);
          expect((await db.ringShare.findUniqueOrThrow({where:{id:a.id}})).product).toBe("saydian-app-cn");
          const publicView=await ring.openShare({token},"saydian-app-cn");
          expect(publicView.snapshot).toMatchObject({kind:"cardiovascular",note:"一起记录"});
          expect(JSON.stringify(publicView.snapshot)).not.toMatch(/systolic|diastolic|treated|cardioInsight/);
          await expect(ring.openShare({token})).rejects.toMatchObject({status:404});
          await expect(controller.share(identity,request,{...payload,inputDigest:"0".repeat(64)})).rejects.toMatchObject({status:409});
          await ring.react({token,visitor:randomUUID(),kind:"cheer"},undefined,"saydian-app-cn");
          expect((await ring.shareReplies(otherId,a.id,undefined,"saydian-app-cn")).reactions).toHaveLength(1);
          await db.ringShare.update({where:{id:a.id},data:{expiresAt:new Date(0)}});
          await expect(ring.openShare({token},"saydian-app-cn")).rejects.toMatchObject({status:404});
        } finally { vi.stubEnv("SAY_RING_SHARING_ENABLED","false"); }
      });

      it("evaluates young-model inputs and shares the matching thirty-year result", async () => {
        vi.stubEnv('DEPLOYMENT_SITE', 'cn'); vi.stubEnv('SAY_RING_SHARING_ENABLED', 'true');
        const original = await db.user.findUniqueOrThrow({ where: { id: otherId } });
        const member = { type: 'MEMBER' as const, id: otherId };
        const session = await db.userSession.create({ data: { userId: otherId, accessJti: randomUUID(),
          refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3600_000) } });
        try {
          await svc.cardiovascularSettings({ enabled: true }, admin);
          await db.user.update({ where: { id: otherId }, data: { birthday: new Date(`${new Date().getUTCFullYear() - 25}-01-01`), heightCm: 170 } });
          await svc.saveCardiovascularProfile(otherId, { answers: questions,
            expectedRevision: (await svc.cardiovascularProfile(otherId, member)).revision }, member);
          const bp = await svc.saveReference(otherId, { metric: 'BLOOD_PRESSURE', method: 'BLOOD_PRESSURE_MONITOR',
            context: 'RESTING', unit: 'mmHg', measuredAt: new Date().toISOString(),
            values: { systolic: 125, diastolic: 78 }, requestKey: randomUUID() }, member);
          const query = { days: '7', pressureKey: 'reference:' + bp.id };
          const pending = await svc.cardiovascularRiskAge(otherId, query, member);
          expect(pending.risk).toMatchObject({ status: 'NEEDS_INPUT', horizonYears: 30, risk30yPercent: null });
          const view = await svc.cardiovascularRiskAge(otherId, { ...query, cancerHistory: 'false' }, member);
          expect(view.risk).toMatchObject({ status: 'READY', horizonYears: 30, risk10yPercent: null, riskAge: null });
          expect(view.risk.risk30yPercent).toBeGreaterThan(0);
          expect(view.inputDigest).not.toBe(pending.inputDigest);
          const ring = new RingExperienceService(db as PrismaService);
          const controller = new SayRingCardiovascularShareController(svc, new MemberScreenLogin(db as PrismaService), ring);
          const token = Buffer.alloc(32, 0x61).toString('base64url');
          const payload = { ...query, days: 7, cancerHistory: false, inputDigest: view.inputDigest,
            reportId: null, token };
          await controller.share({ id: otherId, sessionId: session.id }, { requestId: 'synthetic-young-cardio' } as never, payload);
          const shared = (await ring.openShare({ token })).snapshot;
          expect(shared).toMatchObject({ fields: [{ key: 'risk30yPercent', value: view.risk.risk30yPercent }] });
          expect(JSON.stringify(shared)).not.toMatch(/cancer|systolic|diastolic|heartAge|risk10yPercent/);
          await expect(controller.share({ id: otherId, sessionId: session.id }, {} as never,
            { ...payload, cancerHistory: true, token: Buffer.alloc(32, 0x62).toString('base64url') })).rejects.toMatchObject({ status: 409 });
        } finally {
          await db.user.update({ where: { id: otherId }, data: { birthday: original.birthday, heightCm: original.heightCm } });
          await db.userSession.delete({ where: { id: session.id } }); vi.stubEnv('SAY_RING_SHARING_ENABLED', 'false');
        }
      });

      it("shares a checked member result, delivers one dated reply and expires the public snapshot", async () => {
        vi.stubEnv("DEPLOYMENT_SITE", "cn");
        vi.stubEnv("SAY_RING_SHARING_ENABLED", "true");
        await svc.cardiovascularSettings({ enabled: true }, admin);
        const member = { type: "MEMBER" as const, id: otherId };
        await db.user.update({ where: { id: otherId }, data: { heightCm: 170 } });
        await svc.saveCardiovascularProfile(otherId, {
          answers: questions, expectedRevision: (await svc.cardiovascularProfile(otherId, member)).revision,
        }, member);
        const bp = await svc.saveReference(otherId, {
          metric: "BLOOD_PRESSURE", method: "BLOOD_PRESSURE_MONITOR", context: "RESTING",
          unit: "mmHg", measuredAt: new Date().toISOString(), values: { systolic: 120, diastolic: 80 }, requestKey: randomUUID(),
        }, member);
        const query = { days: "7", pressureKey: "reference:" + bp.id };
        const ring = new RingExperienceService(db as PrismaService);
        const login = new MemberScreenLogin(db as PrismaService);
        const controller = new SayRingCardiovascularShareController(svc, login, ring);
        const view = await svc.cardiovascularRiskAge(otherId, query, member);
        expect(view.risk.status).toBe("READY");
        expect(view.shareCard).toMatchObject({ risk10yPercent: view.risk.risk10yPercent, insight: null });
        const session = await db.userSession.create({ data: {
          userId: otherId, accessJti: randomUUID(), refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3600_000),
        } });
        const identity = { id: otherId, sessionId: session.id };
        const request = { requestId: "synthetic-cardio-share" } as never;
        const token = Buffer.alloc(32, 0x51).toString("base64url");
        const payload = { ...query, days: 7, inputDigest: view.inputDigest, reportId: null, note: "一起散步", token,
          snapshot: { fields: [{ key: "private", value: "do not publish" }] } };
        try {
          const [a, b] = await Promise.all([
            controller.share(identity, request, payload), controller.share(identity, request, payload),
          ]);
          expect(a.id).toBe(b.id);
          expect(+a.expiresAt - Date.now()).toBeCloseTo(7 * 86400000, -4);
          const publicView = await ring.openShare({ token });
          expect(publicView.snapshot).toEqual({
            kind: "cardiovascular", date: view.shareCard!.date, note: "一起散步",
            fields: [{ key: "heartAge", value: view.shareCard!.age }, { key: "risk10yPercent", value: view.risk.risk10yPercent }],
          });
          expect(await ring.shareTitle(publicView.titleRef, "en")).toContain("Cardiovascular health · 一起散步");
          await expect(controller.share(identity, request, { ...payload, inputDigest: "0".repeat(64) })).rejects.toMatchObject({ status: 409 });
          await expect(controller.share(identity, request, { ...payload, note: "different" })).rejects.toMatchObject({ status: 409 });
          await expect(controller.share({ ...identity, id: userId }, request, payload)).rejects.toMatchObject({ status: 401 });
          await expect(ring.shareReplies(userId, a.id)).rejects.toMatchObject({ status: 404 });
          const visitor = randomUUID();
          await ring.react({ token, visitor, kind: "cheer" });
          await ring.react({ token, visitor, kind: "cheer" });
          expect((await ring.shareReplies(otherId, a.id)).reactions).toEqual([{ kind: "cheer", name: null, createdAt: expect.any(Date) }]);
          expect(await db.notification.count({ where: { userId: otherId, deepLink: "/ring/shares/" + a.id } })).toBe(1);
          const key = randomUUID();
          await db.reportCreditLedger.create({ data: {
            userId: otherId, type: "ADMIN_ADJUSTMENT", delta: 2, balanceAfter: 2,
            sourceType: "synthetic-share", sourceId: key, idempotencyKey: key,
          } });
          const job = await svc.generateCardiovascular(otherId, { days: 7, pressureKey: query.pressureKey, inputDigest: view.inputDigest, requestKey: randomUUID() }, member);
          const hr = (await svc.load(otherId, 7, member)).series.find(row => row.metric === "HEART_RATE")!;
          await db.memberHealthAnalysis.update({ where: { id: job.id }, data: {
            status: "READY", generatedAt: new Date(), content: {
              summary: [{ text: "PRIVATE REPORT TEXT", evidence: [hr.key] }], insights: [], suggestions: [], limitations: [],
            },
          } });
          const ready = await svc.cardiovascularRiskAge(otherId, query, member);
          expect(ready.shareCard?.insight?.en).toContain("heart rate");
          const otherToken = Buffer.alloc(32, 0x52).toString("base64url");
          await controller.share(identity, request, { ...payload, reportId: job.id, token: otherToken });
          const withAi = (await ring.openShare({ token: otherToken })).snapshot;
          expect(withAi).toMatchObject({ fields: [
            { key: "heartAge" }, { key: "risk10yPercent" }, { key: "cardioInsight", value: ready.shareCard!.insight },
          ] });
          expect(JSON.stringify(withAi)).not.toMatch(/PRIVATE REPORT TEXT|systolic|diastolic|treated/);
          await svc.voidReference(otherId, bp.id, { reason: "Synthetic test" }, member);
          expect((await ring.openShare({ token })).snapshot).toEqual(publicView.snapshot);
          await expect(controller.share(identity, request, payload)).rejects.toMatchObject({ status: 409 });
          await db.ringShare.update({ where: { id: a.id }, data: { expiresAt: new Date(0) } });
          await expect(ring.openShare({ token })).rejects.toMatchObject({ status: 404 });
          await expect(ring.react({ token, visitor, kind: "hug" })).rejects.toMatchObject({ status: 404 });
          expect((await ring.shareReplies(otherId, a.id)).reactions).toHaveLength(1);
        } finally {
          await db.userSession.delete({ where: { id: session.id } });
          vi.stubEnv("SAY_RING_SHARING_ENABLED", "false");
        }
      });
    });
  },
);

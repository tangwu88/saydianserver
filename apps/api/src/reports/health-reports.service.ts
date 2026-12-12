import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  CreditLedgerType,
  DataQuality,
  MembershipStatus,
  OutboxStatus,
  Prisma,
  ReportStatus as PrismaReportStatus,
} from "@prisma/client";
import type {
  HealthProfileContract,
  HealthReportContract,
  HealthReportEligibilityContract,
} from "@saydian/app-contracts";
import { SLEEP_REPORT_TEMPLATE, sleepReportProgress } from "@saydian/app-contracts";
import { PrismaService } from "../common/prisma.service";
import { safeObject, sha256 } from "../common/crypto";
import { existsSync } from "node:fs";
import PDFDocument from "pdfkit";

import {
  HEALTH_ANALYSIS_NOTICE,
  currentHealthAnalysisConsent,
  findHealthAnalysisNotice,
  healthAnalysisConsentSource,
  healthAnalysisNoticeLocales,
  type HealthAnalysisConsentProfile,
} from "@saydian/health-domain";
import { globalError } from "../auth/global-identity";
import { readSleepAnalysisConsent } from "./sleep-analysis-consent";
import { reportVisuals } from "./report-visuals";
import {
  buildHealthEvidence,
  type EvidenceRecord,
  type HealthEvidence,
} from "../health/health-evidence";
import { foldedHealthRecordPeriodWhere } from "../health/health-record-scope";

const REPORT_WINDOW_DAYS = 30;
const MINIMUM_DISTINCT_DAYS = 3;
const REPORT_TEMPLATE_VERSION = "wellness-report-v2";
type AdminReportOptions = {
  idempotencyKey: string;
  actorId: string;
  requestId?: string;
  bypassMemberConsent?: boolean;
  bypassReportCredit?: boolean;
  validate: (
    tx: Prisma.TransactionClient,
    alreadyCovered: boolean,
  ) => Promise<void>;
};

@Injectable()
export class HealthReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(
    userId: string,
    requestLocale?: string,
  ): Promise<HealthProfileContract> {
    const period = reportPeriod();
    const [profile, records, devices, warningCount, accountLocale] = await Promise.all([
      this.prisma.healthProfile.findUnique({ where: { userId } }),
      this.loadEvidenceRecords(userId, period.from, period.to),
      this.prisma.deviceBinding.findMany({
        where: { userId, unboundAt: null },
        orderBy: { lastSeenAt: "desc" },
        select: {
          id: true,
          model: true,
          displayName: true,
          firmware: true,
          lastSeenAt: true,
        },
      }),
      this.prisma.healthWarningEvent.count({
        where: { userId, observedAt: { gte: period.from, lte: period.to } },
      }),
      this.analysisAccountLocale(userId, this.prisma),
    ]);
    const evidence = buildHealthEvidence(records);
    const [notice, consent] = await Promise.all([
      findHealthAnalysisNotice(
        this.prisma,
        healthAnalysisNoticeLocales(requestLocale, accountLocale),
      ),
      currentHealthAnalysisConsent(this.prisma, userId, profile, accountLocale),
    ]);
    const analysisDocument = notice && {
      version: notice.version,
      locale: notice.locale,
      path: `/api/saydian-app/v2/content/legal/${HEALTH_ANALYSIS_NOTICE}?version=${encodeURIComponent(notice.version)}&locale=${encodeURIComponent(notice.locale)}`,
    };
    return {
      memberId: userId,
      period: isoPeriod(period),
      dataCompleteness: {
        validRecordCount: evidence.validRecordIds.length,
        distinctDays: evidence.distinctDays,
        metricCount: evidence.metrics.length,
      },
      metrics: evidence.metrics.map((metric) => ({
        metric: metric.metric,
        recordCount: metric.recordCount,
        latestObservedAt: metric.latestObservedAt,
        latestValue: metric.latestValue,
      })),
      devices: devices.map((device) => ({
        id: device.id,
        model: device.model,
        displayName: device.displayName,
        ...(device.firmware ? { firmware: device.firmware } : {}),
        ...(device.lastSeenAt
          ? { lastSeenAt: device.lastSeenAt.toISOString() }
          : {}),
      })),
      activeWarningCount: warningCount,
      analysisConsent: {
        availableVersion: analysisDocument?.version ?? null,
        document: analysisDocument,
        granted: Boolean(consent),
        version: profile?.analysisConsentVersion ?? null,
        grantedAt: profile?.analysisConsentedAt?.toISOString() ?? null,
        withdrawnAt: profile?.analysisConsentWithdrawn?.toISOString() ?? null,
      },
    };
  }

  async setAnalysisConsent(
    userId: string,
    input: unknown,
    requestLocale?: string,
  ) {
    const body = safeObject(input);
    const granted = body.granted === true;
    const version = String(body.version ?? "").trim();
    if (granted && (!version || version.length > 80)) {
      throw new BadRequestException("请先阅读并同意健康分析说明");
    }
    const notice = granted
      ? await findHealthAnalysisNotice(
          this.prisma,
          body.locale == null
            ? healthAnalysisNoticeLocales(
                requestLocale,
                await this.analysisAccountLocale(userId, this.prisma),
              )
            : healthAnalysisNoticeLocales(body.locale),
        )
      : null;
    if (granted && !notice)
      throw globalError(
        503,
        "analysis_consent_unavailable",
        "The health analysis notice is not available yet.",
      );
    if (notice && notice.version !== version)
      throw globalError(
        409,
        "consent_outdated",
        "Read and agree to the latest health analysis notice.",
      );
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      if (notice) {
        const source = healthAnalysisConsentSource(notice.locale);
        await tx.consentRecord.upsert({
          where: {
            userId_documentType_version: {
              userId,
              documentType: HEALTH_ANALYSIS_NOTICE,
              version,
            },
          },
          create: {
            userId,
            documentType: HEALTH_ANALYSIS_NOTICE,
            version,
            source,
            acceptedAt: now,
          },
          update: { withdrawnAt: null, source, acceptedAt: now },
        });
      } else {
        await tx.consentRecord.updateMany({
          where: {
            userId,
            documentType: HEALTH_ANALYSIS_NOTICE,
            withdrawnAt: null,
          },
          data: { withdrawnAt: now },
        });
      }
      const profile = await tx.healthProfile.upsert({
        where: { userId },
        create: {
          userId,
          analysisConsentVersion: granted ? version : null,
          analysisConsentedAt: granted ? now : null,
          analysisConsentWithdrawn: granted ? null : now,
        },
        update: granted
          ? {
              analysisConsentVersion: version,
              analysisConsentedAt: now,
              analysisConsentWithdrawn: null,
            }
          : { analysisConsentWithdrawn: now },
      });
      return {
        granted,
        version: granted ? profile.analysisConsentVersion : null,
        grantedAt: granted
          ? (profile.analysisConsentedAt?.toISOString() ?? null)
          : null,
        withdrawnAt: granted
          ? null
          : (profile.analysisConsentWithdrawn?.toISOString() ?? null),
      };
    });
  }

  private async analysisAccountLocale(
    userId: string,
    db: Prisma.TransactionClient,
  ) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { locale: true },
    });
    return user?.locale;
  }

  private async hasCurrentAnalysisConsent(
    userId: string,
    profile: HealthAnalysisConsentProfile | null,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!profile?.analysisConsentedAt || profile.analysisConsentWithdrawn)
      return false;
    const accountLocale = await this.analysisAccountLocale(userId, db);
    return Boolean(
      await currentHealthAnalysisConsent(db, userId, profile, accountLocale),
    );
  }

  async eligibility(
    userId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<HealthReportEligibilityContract> {
    const period = reportPeriod();
    const [records, profile, credits] = await Promise.all([
      this.loadEvidenceRecords(userId, period.from, period.to, db),
      db.healthProfile.findUnique({ where: { userId } }),
      this.availableCredits(userId, db),
    ]);
    const evidence = buildHealthEvidence(records);
    const missing: string[] = [];
    if (evidence.distinctDays < MINIMUM_DISTINCT_DAYS) {
      missing.push(
        `还需要至少${MINIMUM_DISTINCT_DAYS - evidence.distinctDays}天有效记录`,
      );
    }
    if (evidence.validRecordIds.length === 0) {
      missing.push("暂未获取可用于分析的健康记录");
    }
    const consentRequired = !(await this.hasCurrentAnalysisConsent(userId, profile, db));
    return {
      eligible: missing.length === 0,
      period: isoPeriod(period),
      validRecordCount: evidence.validRecordIds.length,
      distinctDays: evidence.distinctDays,
      minimumDistinctDays: MINIMUM_DISTINCT_DAYS,
      missing,
      consentRequired,
      availableCredits: credits.total,
    };
  }

  async create(
    userId: string,
  ): Promise<HealthReportContract & { needsPayment: boolean }> {
    const { reused: _reused, ...report } = await this.createLocked(userId);
    return report;
  }

  async createForAdmin(userId: string, options: AdminReportOptions) {
    const { reused, ...report } = await this.createLocked(userId, options);
    return { report, reused };
  }

  private async createLocked(userId: string, options?: AdminReportOptions) {
    // Every entry point shares this lock. Report, entitlement consumption and
    // outbox must commit together, including different keys for the same input.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"health-report-create:" + userId}, 0))`;
        if (options) await options.validate(tx, true);
        const scope = "admin_health_report_v1";
        const requestHash = sha256(JSON.stringify({ userId }));
        if (options) {
          const previous = await tx.idempotencyRecord.findUnique({
            where: {
              userId_scope_key: { userId, scope, key: options.idempotencyKey },
            },
          });
          if (previous) {
            if (previous.requestHash !== requestHash)
              throw new ConflictException("同一幂等键不能用于不同的报告请求");
            let saved = await tx.healthReport.findFirst({
              where: {
                id: String(safeObject(previous.responseBody).reportId ?? ""),
                userId,
              },
            });
            if (!saved)
              throw new ConflictException("原报告已不可用，请刷新后重新操作");
            await options.validate(
              tx,
              saved.status !== PrismaReportStatus.AWAITING_PAYMENT,
            );
            if (
              options.bypassMemberConsent &&
              saved.status !== PrismaReportStatus.READY &&
              !saved.adminConsentBypass
            ) {
              saved = await tx.healthReport.update({
                where: { id: saved.id },
                data: { adminConsentBypass: true },
              });
            }
            if (
              options.bypassReportCredit &&
              saved.status === PrismaReportStatus.AWAITING_PAYMENT
            ) {
              await this.queueReport(tx, userId, saved.id);
              saved = await tx.healthReport.findUniqueOrThrow({
                where: { id: saved.id },
              });
            }
            await tx.auditLog.create({
              data: {
                actorType: "ADMIN",
                actorId: options.actorId,
                action: "HEALTH_REPORT_GENERATE_REQUEST",
                entityType: "HEALTH_REPORT",
                entityId: saved.id,
                requestId: options.requestId ?? null,
                afterJson: {
                  memberId: userId,
                  reused: true,
                  memberConsentBypassed: options.bypassMemberConsent === true,
                  reportCreditBypassed: options.bypassReportCredit === true,
                },
              },
            });
            return {
              ...serializeReport(saved),
              needsPayment:
                saved.status === PrismaReportStatus.AWAITING_PAYMENT,
              reused: true,
            };
          }
        }
        const period = reportPeriod();
        const [records, profile, memberContext] = await Promise.all([
          this.loadEvidenceRecords(userId, period.from, period.to, tx),
          tx.healthProfile.findUnique({ where: { userId } }),
          this.memberHealthContext(userId, period, tx),
        ]);
        const evidence = buildHealthEvidence(records);
        if (
          evidence.distinctDays < MINIMUM_DISTINCT_DAYS ||
          !evidence.validRecordIds.length
        ) {
          throw new BadRequestException(
            `需要至少${MINIMUM_DISTINCT_DAYS}个不同日期的有效记录，暂不创建支付订单`,
          );
        }
        if (
          !options?.bypassMemberConsent &&
          (!profile?.analysisConsentedAt || profile.analysisConsentWithdrawn)
        ) {
          throw new ForbiddenException("同意健康分析说明后才能生成详细报告");
        }
        if (!options?.bypassMemberConsent) {
          if (!(await this.hasCurrentAnalysisConsent(userId, profile, tx)))
            throw globalError(
              409,
              "consent_outdated",
              "Read and agree to the latest health analysis notice.",
            );
        }
        const inputDigest = evidenceDigest(
          userId,
          period,
          evidence,
          memberContext,
        );
        const reusable = await tx.healthReport.findFirst({
          where: {
            userId,
            inputDigest,
            status: {
              in: [
                PrismaReportStatus.AWAITING_PAYMENT,
                PrismaReportStatus.QUEUED,
                PrismaReportStatus.GENERATING,
                PrismaReportStatus.READY,
              ],
            },
          },
          orderBy: { createdAt: "desc" },
        });
        if (options)
          await options.validate(
            tx,
            Boolean(
              reusable &&
              reusable.status !== PrismaReportStatus.AWAITING_PAYMENT,
            ),
          );
        let report =
          reusable ??
          (await tx.healthReport.create({
            data: {
              userId,
              windowStart: period.from,
              windowEnd: period.to,
              distinctDays: evidence.distinctDays,
              validRecordCount: evidence.validRecordIds.length,
              metricSummary: evidence.metrics.map(
                ({ recordIds: _recordIds, ...metric }) => metric,
              ) as unknown as Prisma.InputJsonValue,
              evidenceIndex: {
                byMetric: evidence.metrics.map((metric) => ({
                  metric: metric.metric,
                  recordIds: metric.recordIds,
                })),
                memberContext,
                dataQuality: {
                  validRecordCount: evidence.validRecordIds.length,
                  excludedRecordCount: evidence.invalidRecordIds.length,
                  distinctDays: evidence.distinctDays,
                  metricCount: evidence.metrics.length,
                  distanceUnitsNormalized: true,
                },
              },
              inputDigest,
              freePreview: buildFreePreview(evidence),
              templateVersion: REPORT_TEMPLATE_VERSION,
              adminConsentBypass: options?.bypassMemberConsent === true,
            },
          }));
        if (
          reusable &&
          options?.bypassMemberConsent &&
          reusable.status !== PrismaReportStatus.READY &&
          !reusable.adminConsentBypass
        ) {
          report = await tx.healthReport.update({
            where: { id: reusable.id },
            data: { adminConsentBypass: true },
          });
        }
        // Consumer reuse retains the original payment flow. Admins may only queue
        // an unpaid report with an existing credit; never create a payment here.
        const queued =
          reusable &&
          (!options || reusable.status !== PrismaReportStatus.AWAITING_PAYMENT)
            ? reusable.status !== PrismaReportStatus.AWAITING_PAYMENT
            : options?.bypassReportCredit
              ? await this.queueReport(tx, userId, report.id)
              : await this.consumeCreditAndQueue(tx, userId, report.id);
        if (options && !queued)
          throw new ConflictException({
            errorKey: "health_report_unavailable",
            message: "报告次数不足，请先取得有效报告权益",
          });
        const current = queued
          ? await tx.healthReport.findUniqueOrThrow({
              where: { id: report.id },
            })
          : report;
        if (options) {
          await tx.auditLog.create({
            data: {
              actorType: "ADMIN",
              actorId: options.actorId,
              action: "HEALTH_REPORT_GENERATE_REQUEST",
              entityType: "HEALTH_REPORT",
              entityId: report.id,
              requestId: options.requestId ?? null,
              afterJson: {
                memberId: userId,
                reused: Boolean(reusable),
                memberConsentBypassed: options.bypassMemberConsent === true,
                reportCreditBypassed: options.bypassReportCredit === true,
              },
            },
          });
          await tx.idempotencyRecord.create({
            data: {
              userId,
              scope,
              key: options.idempotencyKey,
              requestHash,
              responseCode: 201,
              responseBody: { reportId: report.id },
              expiresAt: new Date(Date.now() + 30 * 86_400_000),
            },
          });
        }
        return {
          ...serializeReport(current),
          needsPayment: !queued,
          reused: Boolean(reusable),
        };
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  async list(userId: string) {
    const reports = await this.prisma.healthReport.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return { items: reports.map(serializeReport) };
  }

  async get(userId: string, id: string): Promise<HealthReportContract> {
    const report = await this.ownedReport(userId, id);
    return serializeReport(report);
  }

  async full(userId: string, id: string) {
    const report = await this.ownedReport(userId, id);
    if (report.status === PrismaReportStatus.REVOKED) {
      throw new ForbiddenException("该报告对应权益已退款，暂时无法查看");
    }
    if (report.status !== PrismaReportStatus.READY || !report.fullContent) {
      throw new ConflictException(
        report.status === PrismaReportStatus.FAILED
          ? "报告生成失败，可稍后重试或申请退款"
          : "报告正在准备，请稍后刷新",
      );
    }
    return {
      ...serializeReport(report),
      content: report.fullContent,
      visuals: reportVisuals(report),
      evidence: report.evidenceIndex,
      limitations: [
        "本报告仅基于所示时间范围内的可用数据",
        "手表数据用于日常健康管理参考，不用于诊断或治疗",
        "如有明显不适，请及时就医",
      ],
    };
  }

  async exportPdf(userId: string, id: string): Promise<Buffer> {
    const report = await this.ownedReport(userId, id);
    if (report.status === PrismaReportStatus.REVOKED) {
      throw new ForbiddenException("该报告对应权益已退款，暂时无法导出");
    }
    if (report.status !== PrismaReportStatus.READY || !report.fullContent) {
      throw new ConflictException("报告准备完成后才能导出");
    }
    const font = reportPdfFont();
    if (!font) {
      throw new ServiceUnavailableException("报告导出暂时无法使用，请稍后再试");
    }
    return createReportPdf({
      id: report.id,
      from: report.windowStart,
      to: report.windowEnd,
      distinctDays: report.distinctDays,
      validRecordCount: report.validRecordCount,
      generatedAt: report.generatedAt,
      content: safeObject(report.fullContent),
      font,
    });
  }

  async queuePaidReport(userId: string, reportId: string): Promise<void> {
    const updated = await this.prisma.healthReport.updateMany({
      where: {
        id: reportId,
        userId,
        status: PrismaReportStatus.AWAITING_PAYMENT,
      },
      data: { status: PrismaReportStatus.QUEUED, failureReason: null },
    });
    if (!updated.count) return;
    await this.enqueue(reportId, userId);
  }

  async retry(userId: string, reportId: string): Promise<HealthReportContract> {
    const report = await this.ownedReport(userId, reportId);
    if (report.status !== PrismaReportStatus.FAILED) {
      throw new ConflictException("当前报告不需要重试");
    }
    if (report.templateVersion === SLEEP_REPORT_TEMPLATE) {
      const consent = await readSleepAnalysisConsent(this.prisma, userId);
      if (!consent.granted) throw new ForbiddenException("请先阅读并同意当前 Say Ring 睡眠 AI 分析说明");
    } else {
      const profile = await this.prisma.healthProfile.findUnique({
        where: { userId },
      });
      if (!profile?.analysisConsentedAt || profile.analysisConsentWithdrawn) {
        throw globalError(
          403,
          "analysis_consent_required",
          "Agree to health analysis before retrying this report.",
        );
      }
      if (!(await this.hasCurrentAnalysisConsent(userId, profile))) {
        throw globalError(
          409,
          "consent_outdated",
          "Read and agree to the latest health analysis notice.",
        );
      }
    }
    await this.prisma.healthReport.update({
      where: { id: reportId },
      data: { status: PrismaReportStatus.QUEUED, failureReason: null },
    });
    await this.enqueue(reportId, userId);
    return this.get(userId, reportId);
  }

  private async ownedReport(userId: string, id: string) {
    const report = await this.prisma.healthReport.findFirst({
      where: { id, userId },
    });
    if (!report) throw new NotFoundException("健康报告不存在");
    return report;
  }

  private async loadEvidenceRecords(
    userId: string,
    from: Date,
    to: Date,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const records = await db.healthRecord.findMany({
      where: {
        userId,
        quality: { not: DataQuality.INVALID },
        AND: [foldedHealthRecordPeriodWhere(from, to)],
      },
      orderBy: { observedAt: "asc" },
      take: 20_000,
      include: { ecgArtifact: { select: { id: true } } },
    });
    return records.map((record): EvidenceRecord => ({
      id: record.id,
      metric: record.metric,
      observedAt: record.observedAt,
      timezoneOffsetMinutes: record.timezoneOffsetMinutes,
      values: record.values,
      unit: record.unit,
      quality: record.quality,
      sourceModel: record.sourceModel,
      aggregationLocalDate: record.aggregationLocalDate,
      hasEcgArtifact: Boolean(record.ecgArtifact),
    }));
  }

  private async memberHealthContext(
    userId: string,
    period: { from: Date; to: Date },
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Prisma.InputJsonObject> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        gender: true,
        birthday: true,
        heightCm: true,
        weightKg: true,
        locale: true,
        activityGoal: {
          select: { steps: true, distanceMeters: true, caloriesKcal: true },
        },
        healthProfile: { select: { timezone: true } },
        devices: {
          where: { unboundAt: null },
          orderBy: { lastSeenAt: "desc" },
          take: 10,
          select: {
            vendor: true,
            model: true,
            displayName: true,
            lastSeenAt: true,
          },
        },
        warningEvents: {
          where: { observedAt: { gte: period.from, lte: period.to } },
          orderBy: { observedAt: "desc" },
          take: 1_000,
          select: { metric: true, observedAt: true },
        },
      },
    });
    if (!user) return {};
    const heightCm = finiteNumber(user.heightCm);
    const weightKg = finiteNumber(user.weightKg);
    const ageYears = user.birthday
      ? Math.max(0, fullYears(user.birthday, period.to))
      : null;
    const warningGroups = new Map<
      string,
      { count: number; latestObservedAt: string }
    >();
    for (const warning of user.warningEvents ?? []) {
      const metric = String(warning.metric).toLowerCase();
      const existing = warningGroups.get(metric);
      warningGroups.set(metric, {
        count: (existing?.count ?? 0) + 1,
        latestObservedAt:
          existing?.latestObservedAt ?? warning.observedAt.toISOString(),
      });
    }
    return {
      demographics: {
        gender: String(user.gender ?? "UNSPECIFIED").toLowerCase(),
        ageYears,
        heightCm,
        weightKg,
        bmi:
          heightCm && weightKg
            ? Math.round((weightKg / (heightCm / 100) ** 2) * 100) / 100
            : null,
      },
      locale: user.locale ?? null,
      timezone: user.healthProfile?.timezone ?? null,
      activityGoals: user.activityGoal
        ? {
            steps: user.activityGoal.steps,
            distanceMeters: user.activityGoal.distanceMeters,
            caloriesKcal: user.activityGoal.caloriesKcal,
          }
        : null,
      devices: (user.devices ?? []).map((device) => ({
        vendor: plainContextText(device.vendor),
        model: plainContextText(device.model),
        displayName: plainContextText(device.displayName),
        lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
      })),
      warningSummary: [...warningGroups.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([metric, value]) => ({ metric, ...value })),
      privacy:
        "De-identified context: name, phone, email, account identifiers and device hardware identifiers are excluded.",
    } as Prisma.InputJsonObject;
  }

  private async availableCredits(
    userId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const now = new Date();
    const [memberships, standalone] = await Promise.all([
      db.healthMembership.findMany({
        where: {
          userId,
          status: MembershipStatus.ACTIVE,
          startsAt: { lte: now },
          expiresAt: { gt: now },
          remainingCredits: { gt: 0 },
        },
        orderBy: { expiresAt: "asc" },
      }),
      db.reportCreditLedger.aggregate({
        where: { userId, membershipId: null },
        _sum: { delta: true },
      }),
    ]);
    const membershipCredits = memberships.reduce(
      (total, membership) => total + membership.remainingCredits,
      0,
    );
    const standaloneCredits = Math.max(0, standalone._sum.delta ?? 0);
    return {
      total: membershipCredits + standaloneCredits,
      membershipCredits,
      standaloneCredits,
      memberships,
    };
  }

  private async consumeCreditAndQueue(
    tx: Prisma.TransactionClient,
    userId: string,
    reportId: string,
  ) {
    const existing = await tx.reportCreditLedger.findUnique({
      where: { idempotencyKey: `report-consume:${reportId}` },
    });
    if (existing) return true;
    const now = new Date();
    const membership = await tx.healthMembership.findFirst({
      where: {
        userId,
        status: MembershipStatus.ACTIVE,
        startsAt: { lte: now },
        expiresAt: { gt: now },
        remainingCredits: { gt: 0 },
      },
      orderBy: { expiresAt: "asc" },
    });
    const standalone = await tx.reportCreditLedger.aggregate({
      where: { userId, membershipId: null },
      _sum: { delta: true },
    });
    const membershipCredits = await tx.healthMembership.aggregate({
      where: {
        userId,
        status: MembershipStatus.ACTIVE,
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      _sum: { remainingCredits: true },
    });
    const currentBalance =
      Math.max(0, standalone._sum.delta ?? 0) +
      (membershipCredits._sum.remainingCredits ?? 0);
    if (membership) {
      const changed = await tx.healthMembership.updateMany({
        where: { id: membership.id, remainingCredits: { gt: 0 } },
        data: { remainingCredits: { decrement: 1 } },
      });
      if (!changed.count) return false;
      await tx.reportCreditLedger.create({
        data: {
          userId,
          type: CreditLedgerType.CONSUME,
          delta: -1,
          balanceAfter: Math.max(0, currentBalance - 1),
          sourceType: "health_membership",
          sourceId: membership.id,
          membershipId: membership.id,
          healthReportId: reportId,
          expiresAt: membership.expiresAt,
          idempotencyKey: `report-consume:${reportId}`,
        },
      });
    } else if ((standalone._sum.delta ?? 0) > 0) {
      await tx.reportCreditLedger.create({
        data: {
          userId,
          type: CreditLedgerType.CONSUME,
          delta: -1,
          balanceAfter: Math.max(0, currentBalance - 1),
          sourceType: "report_credit",
          sourceId: reportId,
          healthReportId: reportId,
          idempotencyKey: `report-consume:${reportId}`,
        },
      });
    } else {
      return false;
    }
    await this.queueReport(tx, userId, reportId);
    return true;
  }

  private async queueReport(
    tx: Prisma.TransactionClient,
    userId: string,
    reportId: string,
  ) {
    await tx.healthReport.update({
      where: { id: reportId },
      data: { status: PrismaReportStatus.QUEUED },
    });
    await tx.outboxEvent.upsert({
      where: { eventId: `health-report-generate:${reportId}` },
      create: {
        eventId: `health-report-generate:${reportId}`,
        eventType: "health_report_generate",
        aggregateType: "health_report",
        aggregateId: reportId,
        payload: { userId, reportId },
      },
      update: {
        status: OutboxStatus.PENDING,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });
    return true;
  }

  private async enqueue(reportId: string, userId: string): Promise<void> {
    await this.prisma.outboxEvent.upsert({
      where: { eventId: `health-report-generate:${reportId}` },
      create: {
        eventId: `health-report-generate:${reportId}`,
        eventType: "health_report_generate",
        aggregateType: "health_report",
        aggregateId: reportId,
        payload: { userId, reportId },
      },
      update: {
        status: OutboxStatus.PENDING,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });
  }
}

function reportPeriod(now = new Date()) {
  return {
    from: new Date(now.valueOf() - REPORT_WINDOW_DAYS * 24 * 60 * 60 * 1_000),
    to: now,
  };
}

function isoPeriod(period: { from: Date; to: Date }) {
  return { from: period.from.toISOString(), to: period.to.toISOString() };
}

type ReportPdfFont = { path: string; family?: string };

function reportPdfFont(): ReportPdfFont | null {
  const configured = String(process.env.REPORT_PDF_FONT_PATH ?? "").trim();
  const family = String(process.env.REPORT_PDF_FONT_FAMILY ?? "").trim();
  const candidates = [
    configured,
    "/usr/share/fonts/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "C:\\Windows\\Fonts\\simhei.ttf",
  ].filter(Boolean);
  const path = candidates.find((candidate) => existsSync(candidate));
  if (!path) return null;
  return family ? { path, family } : { path };
}

async function createReportPdf(input: {
  id: string;
  from: Date;
  to: Date;
  distinctDays: number;
  validRecordCount: number;
  generatedAt: Date | null;
  content: Record<string, unknown>;
  font: ReportPdfFont;
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const document = new PDFDocument({
      size: "A4",
      margins: { top: 52, right: 52, bottom: 52, left: 52 },
      info: {
        Title: "Saydian赛电健康管理参考报告",
        Author: "Saydian赛电",
        Subject: "AI生成的健康管理参考",
      },
    });
    document.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    document.on("error", reject);
    document.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      if (input.font.family) document.font(input.font.path, input.font.family);
      else document.font(input.font.path);
      document
        .fontSize(22)
        .fillColor("#17202c")
        .text("Saydian赛电健康管理参考报告");
      document.moveDown(0.35);
      document
        .fontSize(11)
        .fillColor("#a32939")
        .text("AI生成内容 · 仅供日常健康管理参考");
      document.moveDown(0.8);
      document.fontSize(10).fillColor("#5d6670");
      document.text(
        `数据区间：${dateLabel(input.from)} 至 ${dateLabel(input.to)}`,
      );
      document.text(
        `数据完整度：${input.distinctDays}个自然日，${input.validRecordCount}条有效记录`,
      );
      document.text(`报告编号：${input.id}`);
      document.text(
        `生成时间：${input.generatedAt ? input.generatedAt.toISOString() : "未获取"}`,
      );
      document.moveDown(1.1);

      pdfSection(document, "概览", [
        plainPdfText(input.content.overview, "暂未获取概览"),
      ]);
      pdfSection(document, "趋势", pdfTextList(input.content.trends));
      pdfSection(
        document,
        "健康管理建议",
        pdfTextList(input.content.suggestions),
      );
      pdfSection(document, "数据局限", pdfTextList(input.content.limitations));

      document.moveDown(0.8);
      document
        .fontSize(10)
        .fillColor("#a32939")
        .text(
          plainPdfText(
            input.content.safetyNotice,
            "本报告不用于诊断或治疗；如有明显不适，请及时就医。",
          ),
          { lineGap: 4 },
        );
      document.end();
    } catch (error) {
      document.removeAllListeners();
      reject(error);
    }
  });
}

function pdfSection(
  document: PDFKit.PDFDocument,
  title: string,
  items: string[],
) {
  document.fontSize(15).fillColor("#17202c").text(title);
  document.moveDown(0.35);
  const rows = items.length ? items : ["未获取"];
  for (const item of rows) {
    document.fontSize(10.5).fillColor("#303942").text(`• ${item}`, {
      indent: 8,
      lineGap: 4,
    });
    document.moveDown(0.25);
  }
  document.moveDown(0.55);
}

function pdfTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 20)
    .map((item) => {
      if (item !== null && typeof item === "object" && !Array.isArray(item)) {
        const row = item as Record<string, unknown>;
        const metric = plainPdfText(row.metric, "");
        const text = plainPdfText(row.text, "");
        return text ? `${metric ? `${metric}：` : ""}${text}` : "";
      }
      return plainPdfText(item, "");
    })
    .filter(Boolean);
}

function plainPdfText(value: unknown, fallback: string): string {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2_000);
  return text || fallback;
}

function dateLabel(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function evidenceDigest(
  userId: string,
  period: { from: Date; to: Date },
  evidence: HealthEvidence,
  memberContext: Prisma.InputJsonObject,
) {
  return sha256(
    JSON.stringify({
      userId,
      template: REPORT_TEMPLATE_VERSION,
      evidenceVersion: "distance-meters-v1",
      from: period.from.toISOString().slice(0, 10),
      to: period.to.toISOString().slice(0, 10),
      recordIds: [...evidence.validRecordIds].sort(),
      memberContext,
    }),
  );
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "")
    return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function fullYears(birthday: Date, at: Date): number {
  let years = at.getUTCFullYear() - birthday.getUTCFullYear();
  if (
    at.getUTCMonth() < birthday.getUTCMonth() ||
    (at.getUTCMonth() === birthday.getUTCMonth() &&
      at.getUTCDate() < birthday.getUTCDate())
  )
    years--;
  return years;
}

function plainContextText(value: unknown): string | null {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return text || null;
}

function buildFreePreview(evidence: HealthEvidence): Prisma.InputJsonObject {
  return {
    title: "近30天健康概览",
    summary:
      evidence.metrics.length > 0
        ? `已汇总${evidence.distinctDays}天、${evidence.metrics.length}类有效健康数据。`
        : "暂未获取可用于分析的健康数据。",
    metricCount: evidence.metrics.length,
    distinctDays: evidence.distinctDays,
    validRecordCount: evidence.validRecordIds.length,
    disclaimer: "健康数据和AI分析仅供日常健康管理参考，不用于诊断或治疗。",
  };
}

export function serializeReport(report: {
  id: string;
  status: PrismaReportStatus;
  windowStart: Date;
  windowEnd: Date;
  distinctDays: number;
  validRecordCount: number;
  freePreview: unknown;
  aiGenerated: boolean;
  generatedAt: Date | null;
  createdAt: Date;
  templateVersion?: string;
  fullContent?: unknown;
  generationAttempts?: number;
  failureReason?: string | null;
}): HealthReportContract {
  const sleep = report.templateVersion === SLEEP_REPORT_TEMPLATE;
  const score = safeObject(safeObject(report.fullContent).sleepScore).value;
  const progress = sleepReportProgress(report.status, report.generationAttempts, report.failureReason);
  return {
    ...(sleep
      ? {
          reportType: "sleep" as const,
          generationAttempts: Math.max(0, report.generationAttempts ?? 0),
          ...(progress ? { progressMessage: progress } : {}),
          sleepScore:
            report.status === PrismaReportStatus.READY &&
            report.aiGenerated &&
            typeof score === "number" &&
            Number.isInteger(score) &&
            score >= 0 &&
            score <= 100
              ? score
              : null,
        }
      : {}),
    id: report.id,
    status: report.status.toLowerCase() as HealthReportContract["status"],
    period: {
      from: report.windowStart.toISOString(),
      to: report.windowEnd.toISOString(),
    },
    dataCompleteness: {
      validRecordCount: report.validRecordCount,
      distinctDays: report.distinctDays,
    },
    freePreview: safeObject(report.freePreview),
    aiGenerated: report.aiGenerated,
    aiLabel: report.aiGenerated ? "AI生成的健康管理参考" : "健康数据概览",
    generatedAt: report.generatedAt?.toISOString() ?? null,
    createdAt: report.createdAt.toISOString(),
  };
}

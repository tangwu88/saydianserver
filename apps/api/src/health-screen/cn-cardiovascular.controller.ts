import { businessWritesPaused } from "@saydian/app-contracts";
import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { RingExperienceService } from "../ring-experience/ring-experience.service";
import { cnRingProduct } from "../ring-experience/ring-contract";
import { ApiTags } from "@nestjs/swagger";
import {
  CurrentUser,
  type AuthenticatedUser,
  type RequestWithContext,
} from "../common/request-context";
import { UserAuthGuard } from "../common/user-auth.guard";
import { PrismaService } from "../common/prisma.service";
import {
  HealthScreenError,
  CN_CARDIO_PRODUCT,
  CN_CARDIO_NOTICE,
  cnCardiovascularConsent,
  cnCardiovascularPolicy,
  requireCnCardiovascular,
  object,
  analysisConsent,
  authorizeScreen,
} from "@saydian/health-domain";
import { HealthScreenService } from "./health-screen.service";
import { ContentService } from "../content/content.service";

@ApiTags("cn-cardiovascular-self")
@Controller("api/saydian-app/v2/health/cardiovascular-cn")
@UseGuards(UserAuthGuard)
export class CnCardiovascularController {
  constructor(
    private readonly service: HealthScreenService,
    private readonly db: PrismaService,
    private readonly ring: RingExperienceService,
    private readonly content: ContentService,
  ) {}
  private actor(user: AuthenticatedUser) {
    return { type: "MEMBER" as const, id: user.id };
  }
  private gate(ai = false) {
    return this.service.handle(() => requireCnCardiovascular(this.db, ai));
  }
  @Get("ecg-interpretation")
  @Header("Cache-Control", "no-store")
  async ecgInterpretationNotice() {
    await this.gate(true);
    return this.content.ecgInterpretationNotice();
  }
  @Post("ecg-interpretation")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async ecgInterpretation(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    await this.gate(true);
    return this.content.interpretEcg(user.id, body, () => this.gate(true));
  }
  @Get("status")
  @Header("Cache-Control", "no-store")
  status() {
    return cnCardiovascularPolicy(this.db);
  }
  @Get("profile")
  @Header("Cache-Control", "no-store")
  async profile(
    @CurrentUser() u: AuthenticatedUser,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    return this.service.profileGate(u.id, this.actor(u), r.requestId);
  }
  @Post("profile")
  @Header("Cache-Control", "no-store")
  async saveProfile(
    @CurrentUser() u: AuthenticatedUser,
    @Body() b: unknown,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    return this.service.completeProfile(u.id, b, this.actor(u), r.requestId);
  }
  @Get("risk-profile")
  @Header("Cache-Control", "no-store")
  async riskProfile(
    @CurrentUser() u: AuthenticatedUser,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    return this.service.cardiovascularProfile(u.id, this.actor(u), r.requestId);
  }
  @Patch("risk-profile")
  @Header("Cache-Control", "no-store")
  async saveRiskProfile(
    @CurrentUser() u: AuthenticatedUser,
    @Body() b: unknown,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    return this.service.saveCardiovascularProfile(
      u.id,
      b,
      this.actor(u),
      r.requestId,
    );
  }
  @Get("references")
  @Header("Cache-Control", "no-store")
  async references(
    @CurrentUser() u: AuthenticatedUser,
    @Query("cursor") cursor: string,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    const page = await this.service.references(u.id, cursor, this.actor(u), r.requestId);
    return { ...page, items: page.items.filter(row => row.metric === "BLOOD_PRESSURE") };
  }
  @Post("references")
  @Header("Cache-Control", "no-store")
  async saveReference(
    @CurrentUser() u: AuthenticatedUser,
    @Body() b: unknown,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    if (!b || typeof b !== "object" || (b as { metric?: string }).metric !== "BLOOD_PRESSURE") throw new BadRequestException("本入口仅录入血压计参考值");
    return this.service.saveReference(u.id, b, this.actor(u), r.requestId);
  }
  @Post("references/:id/void")
  @Header("Cache-Control", "no-store")
  async voidReference(
    @CurrentUser() u: AuthenticatedUser,
    @Param("id") id: string,
    @Body() b: unknown,
    @Req() r: RequestWithContext,
  ) {
    await this.gate();
    return this.service.voidReference(u.id, id, b, this.actor(u), r.requestId);
  }
  @Get("consent")
  @Header("Cache-Control", "no-store")
  async consent(@CurrentUser() u: AuthenticatedUser) {
    const c = await cnCardiovascularConsent(this.db, u.id);
    return {
      granted: c.granted,
      version: c.version,
      document: c.document
        ? {
            title: c.document.title,
            version: c.document.version,
            contentHtml: c.document.contentHtml,
          }
        : null,
    };
  }
  @Post("consent")
  @Header("Cache-Control", "no-store")
  async saveConsent(
    @CurrentUser() u: AuthenticatedUser,
    @Body() b: { granted?: boolean; version?: string },
  ) {
    if (b?.granted === true) await this.gate(true);
    return this.service.handle(async () => {
      if (typeof b?.granted !== "boolean")
        throw new HealthScreenError("invalid_consent", "请明确是否授权", 400);
      if (b.granted && businessWritesPaused(process.env))
        throw new HealthScreenError("writes_paused", "当前暂停新增授权", 409);
      await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id}::uuid FOR UPDATE`;
        if (!b.granted) {
          await tx.consentRecord.updateMany({
            where: {
              userId: u.id,
              documentType: CN_CARDIO_NOTICE,
              withdrawnAt: null,
            },
            data: { withdrawnAt: new Date() },
          });
          return;
        }
        const current = await cnCardiovascularConsent(tx, u.id);
        if (!current.document || current.version !== b.version)
          throw new HealthScreenError(
            "consent_changed",
            "说明已更新，请重新阅读",
            409,
          );
        const now = new Date();
        await tx.consentRecord.upsert({
          where: {
            userId_documentType_version: {
              userId: u.id,
              documentType: CN_CARDIO_NOTICE,
              version: current.version!,
            },
          },
          create: {
            userId: u.id,
            documentType: CN_CARDIO_NOTICE,
            version: current.version!,
            source: CN_CARDIO_PRODUCT,
            acceptedAt: now,
          },
          update: {
            withdrawnAt: null,
            acceptedAt: now,
            source: CN_CARDIO_PRODUCT,
          },
        });
      });
      return { granted: b.granted };
    });
  }
  @Get("risk-age")
  @Header("Cache-Control", "no-store")
  async risk(
    @CurrentUser() u: AuthenticatedUser,
    @Query()
    q: { days?: string; pressureKey?: string; restingConfirmed?: string; cancerHistory?: string },
    @Req() r: RequestWithContext,
  ) {
    const policy = await this.gate();
    const view = await this.service.cardiovascularRiskAge(
      u.id,
      q,
      this.actor(u),
      r.requestId,
      CN_CARDIO_PRODUCT,
    );
    if (policy.aiEnabled) return view;
    return {
      ...view,
      report: null,
      reportStale: false,
      availability: {
        ...view.availability,
        canGenerate: false,
        reasons: [...view.availability.reasons, "本APP心血管AI分析暂未开放"],
      },
    };
  }
  @Post("shares")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 24, ttl: 60_000 } })
  async share(@CurrentUser() user: AuthenticatedUser, @Req() request: RequestWithContext, @Body() input: unknown) {
    await this.gate();
    if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停创建分享");
    const { token, note, days, pressureKey, restingConfirmed, cancerHistory, inputDigest, reportId, kind } = object(input);
    // Earlier unpublished clients previewed a single result; never widen that share.
    if (kind !== undefined || typeof days !== "number" || ![7, 30, 90].includes(days) ||
        typeof inputDigest !== "string" || !/^[a-f0-9]{64}$/.test(inputDigest) ||
        (pressureKey !== undefined && typeof pressureKey !== "string") ||
        (restingConfirmed !== undefined && typeof restingConfirmed !== "boolean") ||
        (cancerHistory !== undefined && typeof cancerHistory !== "boolean") ||
        (reportId != null && typeof reportId !== "string")) {
      throw new BadRequestException("请先打开当前心血管报告");
    }
    return this.ring.createCardiovascularShare(user.id, token, note, async () => {
      const policy = await this.gate();
      const view = await this.service.cardiovascularRiskAge(user.id, {
        days: String(days), pressureKey, restingConfirmed: restingConfirmed?.toString(), cancerHistory: cancerHistory?.toString(),
      }, this.actor(user), request.requestId, CN_CARDIO_PRODUCT);
      const currentReport = policy.aiEnabled && !view.reportStale && view.report?.status === "READY" ? view.report.id : null;
      if (view.inputDigest !== inputDigest || (reportId ?? null) !== currentReport) {
        throw new ConflictException({ errorKey: "data_changed", message: "报告已更新，请刷新后分享" });
      }
      return view.shareCard ?? null;
    }, cnRingProduct);
  }
  @Post("reports")
  @Header("Cache-Control", "no-store")
  async generate(
    @CurrentUser() u: AuthenticatedUser,
    @Body() b: unknown,
    @Req() r: RequestWithContext,
  ) {
    await this.gate(true);
    return this.service.generateCardiovascular(
      u.id,
      b,
      this.actor(u),
      r.requestId,
      CN_CARDIO_PRODUCT,
    );
  }
  @Get("reports")
  @Header("Cache-Control", "no-store")
  async history(
    @CurrentUser() u: AuthenticatedUser,
    @Query("cursor") cursor: string,
  ) {
    await this.gate(true);
    return this.service.handle(() =>
      this.db.$transaction(async (tx) => {
        await authorizeScreen(tx, this.actor(u), u.id, true);
        const consentSnapshot = await analysisConsent(
          tx,
          u.id,
          false,
          false,
          CN_CARDIO_PRODUCT,
        );
        const where = {
          userId: u.id,
          kind: "CARDIOVASCULAR",
          sourceProduct: CN_CARDIO_PRODUCT,
          consentSnapshot,
          consentBypass: false,
        };
        if (
          cursor &&
          (!/^[a-f\d-]{36}$/i.test(cursor) ||
            !(await tx.memberHealthAnalysis.findFirst({
              where: { ...where, id: cursor },
            })))
        )
          return { items: [], nextCursor: null };
        const rows = await tx.memberHealthAnalysis.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 21,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        return {
          items: rows
            .slice(0, 20)
            .map((row) => ({
              id: row.id,
              status: row.status,
              period: row.period,
              createdAt: row.createdAt.toISOString(),
              generatedAt: row.generatedAt?.toISOString() ?? null,
            })),
          nextCursor: rows.length > 20 ? rows[19]!.id : null,
        };
      }),
    );
  }
  @Get("reports/:id")
  @Header("Cache-Control", "no-store")
  async report(
    @CurrentUser() u: AuthenticatedUser,
    @Param("id") id: string,
    @Req() r: RequestWithContext,
  ) {
    await this.gate(true);
    return this.service.cardiovascularReport(
      u.id,
      id,
      this.actor(u),
      r.requestId,
      CN_CARDIO_PRODUCT,
    );
  }
}

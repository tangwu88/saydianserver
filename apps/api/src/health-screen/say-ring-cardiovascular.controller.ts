import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, Param,
  Patch, Post, Query, Req, UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ApiTags } from "@nestjs/swagger";
import { businessWritesPaused, type CardiovascularView } from "@saydian/app-contracts";
import {
  analysisConsent, HealthScreenError, object, requireRingCardiovascular, ringCardiovascularPolicy, RING_CARDIO_PRODUCT,
} from "@saydian/health-domain";
import { PrismaService } from "../common/prisma.service";
import { CurrentUser, type AuthenticatedUser, type RequestWithContext } from "../common/request-context";
import { UserAuthGuard } from "../common/user-auth.guard";
import { HealthReportsService } from "../reports/health-reports.service";
import { RingExperienceService } from "../ring-experience/ring-experience.service";
import { HealthScreenService } from "./health-screen.service";
import { cardiovascularShareCard } from "./say-ring-cardiovascular-share";

type RiskQuery = { days?: string; pressureKey?: string; restingConfirmed?: string };

@ApiTags("say-ring-cardiovascular-self")
@Controller("api/saydian-app/v2/ring/cardiovascular")
@UseGuards(UserAuthGuard)
export class SayRingCardiovascularController {
  constructor(
    private readonly screen: HealthScreenService,
    private readonly db: PrismaService,
    private readonly reports: HealthReportsService,
    private readonly ring: RingExperienceService,
  ) {}

  private actor(user: AuthenticatedUser) {
    return { type: "MEMBER" as const, id: user.id };
  }

  private gate(ai = false) {
    return this.screen.handle(() => requireRingCardiovascular(this.db, ai));
  }

  @Get("status")
  @Header("Cache-Control", "no-store")
  async status() {
    return { product: RING_CARDIO_PRODUCT, ...await ringCardiovascularPolicy(this.db) };
  }

  @Get("profile")
  @Header("Cache-Control", "no-store")
  async profile(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext) {
    await this.gate();
    return this.screen.profileGate(u.id, this.actor(u), r.requestId);
  }

  @Post("profile")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  async saveProfile(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Body() body: unknown) {
    await this.gate();
    return this.screen.completeProfile(u.id, body, this.actor(u), r.requestId);
  }

  @Get("risk-profile")
  @Header("Cache-Control", "no-store")
  riskProfile(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext) {
    return this.screen.cardiovascularProfile(u.id, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Patch("risk-profile")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  saveRiskProfile(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Body() body: unknown) {
    return this.screen.saveCardiovascularProfile(u.id, body, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Post("references")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  saveReference(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Body() input: unknown) {
    const body = object(input);
    if (body.restingConfirmed !== true) throw new BadRequestException("请确认这是静息上臂血压计读数");
    return this.screen.saveReference(u.id, {
      metric: "BLOOD_PRESSURE", method: "BLOOD_PRESSURE_MONITOR", context: "RESTING", unit: "mmHg",
      measuredAt: body.measuredAt, values: body.values, requestKey: body.requestKey,
    }, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Get("consent")
  @Header("Cache-Control", "no-store")
  async consent(@CurrentUser() u: AuthenticatedUser) {
    const [document, approved] = await Promise.all([
      this.reports.analysisConsentDocument(u.id),
      analysisConsent(this.db, u.id, false).catch((error: unknown) => {
        if (error instanceof HealthScreenError) return null;
        throw error;
      }),
    ]);
    return { document, granted: approved !== null };
  }

  @Post("consent")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async saveConsent(@CurrentUser() u: AuthenticatedUser, @Body() body: unknown) {
    const { granted, version } = object(body);
    if (typeof granted !== "boolean") throw new BadRequestException("请明确是否授权");
    if (granted) {
      await this.gate(true);
      if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停新增授权");
    }
    return this.reports.setAnalysisConsent(u.id, { granted, version });
  }

  @Get("risk-age")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  async risk(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Query() query: RiskQuery) {
    const view = await this.getView(u, r, query);
    return { ...view, shareCard: cardiovascularShareCard(view) };
  }

  private getView(u: AuthenticatedUser, r: RequestWithContext, query: RiskQuery): Promise<CardiovascularView> {
    return this.screen.cardiovascularRiskAge(u.id, query, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Post("reports")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  generate(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Body() body: unknown) {
    return this.screen.generateCardiovascular(u.id, body, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Get("reports/:id")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  report(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Param("id") id: string) {
    return this.screen.cardiovascularReport(u.id, id, this.actor(u), r.requestId, RING_CARDIO_PRODUCT);
  }

  @Post("shares")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 24, ttl: 60_000 } })
  async share(@CurrentUser() u: AuthenticatedUser, @Req() r: RequestWithContext, @Body() input: unknown) {
    await this.gate();
    if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停创建分享");
    const body = object(input);
    const { days, pressureKey, restingConfirmed, inputDigest, reportId } = body;
    if (![7, 30, 90].some((period) => period === days) ||
        typeof inputDigest !== "string" || !/^[a-f0-9]{64}$/.test(inputDigest)) {
      throw new BadRequestException("请先打开当前心血管报告");
    }
    return this.ring.createCardiovascularShare(u.id, body.token, body.note, async () => {
      const view = await this.getView(u, r, {
        days: String(days), pressureKey: pressureKey as string, restingConfirmed: restingConfirmed as string,
      });
      const currentReport = view.reportStale || view.report?.status !== "READY" ? null : view.report.id;
      if (view.inputDigest !== inputDigest || (reportId ?? null) !== currentReport) {
        throw new ConflictException({ errorKey: "data_changed", message: "报告已更新，请刷新后分享" });
      }
      return cardiovascularShareCard(view);
    });
  }
}

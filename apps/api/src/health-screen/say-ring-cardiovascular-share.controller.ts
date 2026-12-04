import { BadRequestException, Body, ConflictException, Controller, Header, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { businessWritesPaused } from "@saydian/app-contracts";
import { object } from "@saydian/health-domain";
import { CurrentUser, type AuthenticatedUser, type RequestWithContext } from "../common/request-context";
import { UserAuthGuard } from "../common/user-auth.guard";
import { RingExperienceService } from "../ring-experience/ring-experience.service";
import { HealthScreenService } from "./health-screen.service";
import { MemberScreenLogin } from "./member-screen-login";

@ApiTags("say-ring-cardiovascular-self")
@Controller("api/saydian-app/v2/ring/cardiovascular")
@UseGuards(UserAuthGuard)
export class SayRingCardiovascularShareController {
  constructor(
    private readonly screen: HealthScreenService,
    private readonly login: MemberScreenLogin,
    private readonly ring: RingExperienceService,
  ) {}

  @Post("shares")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 24, ttl: 60_000 } })
  async share(@CurrentUser() user: AuthenticatedUser, @Req() request: RequestWithContext, @Body() input: unknown) {
    if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停创建分享");
    await this.login.requireMemberAccess(user);
    const { token, note, days, pressureKey, restingConfirmed, cancerHistory, inputDigest, reportId } = object(input);
    if (typeof days !== "number" || ![7, 30, 90].includes(days) ||
        typeof inputDigest !== "string" || !/^[a-f0-9]{64}$/.test(inputDigest) ||
        (pressureKey !== undefined && typeof pressureKey !== "string") ||
        (restingConfirmed !== undefined && typeof restingConfirmed !== "boolean") ||
        (cancerHistory !== undefined && typeof cancerHistory !== 'boolean') ||
        (reportId != null && typeof reportId !== "string")) {
      throw new BadRequestException("请先打开当前心血管报告");
    }
    return this.ring.createCardiovascularShare(user.id, token, note, async () => {
      const view = await this.screen.cardiovascularRiskAge(user.id, {
        days: String(days), pressureKey, restingConfirmed: restingConfirmed?.toString(), cancerHistory: cancerHistory?.toString(),
      }, { type: "MEMBER", id: user.id }, request.requestId);
      const currentReport = !view.reportStale && view.report?.status === "READY" ? view.report.id : null;
      if (view.inputDigest !== inputDigest || (reportId ?? null) !== currentReport) {
        throw new ConflictException({ errorKey: "data_changed", message: "报告已更新，请刷新后分享" });
      }
      return view.shareCard ?? null;
    });
  }
}

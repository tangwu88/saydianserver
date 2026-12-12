import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { RawResponse } from "../common/raw-response.decorator";
import { UserAuthGuard } from "../common/user-auth.guard";
import {
  CurrentUser,
  type AuthenticatedUser,
} from "../common/request-context";
import { HealthReportsService } from "./health-reports.service";
import { SleepReportsService } from "./sleep-reports.service";

@ApiTags("health-reports")
@Controller("api/saydian-app/v2/health")
@UseGuards(UserAuthGuard)
export class HealthReportsController {
  constructor(
    private readonly reports: HealthReportsService,
    private readonly sleepReports: SleepReportsService,
  ) {}

  @Get("sleep-reports/availability")
  sleepAvailability(@CurrentUser() user: AuthenticatedUser) {
    return this.sleepReports.availability(user.id);
  }

  @Post("sleep-reports/analysis-consent")
  sleepAnalysisConsent(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.sleepReports.setAnalysisConsent(user.id, body);
  }

  @Get("sleep-reports")
  sleepReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query("sdkDate") sdkDate: string,
    @Query("sourceKey") sourceKey: string,
    @Query("sourceHash") sourceHash: string,
  ) {
    return this.sleepReports.find(user.id, sdkDate, sourceKey, sourceHash);
  }

  @Post("sleep-reports")
  createSleepReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    return this.sleepReports.create(user.id, body);
  }

  @Get("profile")
  profile(
    @CurrentUser() user: AuthenticatedUser,
    @Headers("accept-language") requestLocale?: string,
  ) {
    return this.reports.profile(user.id, requestLocale);
  }

  @Post("profile/analysis-consent")
  setAnalysisConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
    @Headers("accept-language") requestLocale?: string,
  ) {
    return this.reports.setAnalysisConsent(user.id, body, requestLocale);
  }

  @Get("reports/eligibility")
  eligibility(@CurrentUser() user: AuthenticatedUser) {
    return this.reports.eligibility(user.id);
  }

  @Get("reports")
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.reports.list(user.id);
  }

  @Post("reports")
  create(@CurrentUser() user: AuthenticatedUser) {
    return this.reports.create(user.id);
  }

  @Get("reports/:id")
  get(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.reports.get(user.id, id);
  }

  @Get("reports/:id/full")
  full(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.reports.full(user.id, id);
  }

  @Get("reports/:id/export")
  @RawResponse()
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Res() response: Response,
  ) {
    const pdf = await this.reports.exportPdf(user.id, id);
    response.set({
      "content-type": "application/pdf",
      "content-length": String(pdf.byteLength),
      "content-disposition": `attachment; filename="saydian-health-report-${id}.pdf"`,
      "cache-control": "private, no-store",
    });
    response.send(pdf);
  }

  @Post("reports/:id/retry")
  retry(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.reports.retry(user.id, id);
  }
}

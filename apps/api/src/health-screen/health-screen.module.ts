import { CnCardiovascularController } from "./cn-cardiovascular.controller";
import { Module } from "@nestjs/common";
import { HealthScreenService } from "./health-screen.service";
import { AuthModule } from "../auth/auth.module";
import { ScreenLoginController,ScreenScanController,OwnHealthScreenController } from "./member-health-screen.controller";
import { MemberScreenLogin,MemberScreenGuard } from "./member-screen-login";
import { HealthReportsModule } from "../reports/health-reports.module";
import { RingExperienceModule } from "../ring-experience/ring-experience.module";
import { SayRingCardiovascularController } from "./say-ring-cardiovascular.controller";

@Module({
  imports: [AuthModule, HealthReportsModule, RingExperienceModule],
  controllers: [CnCardiovascularController, ScreenLoginController, ScreenScanController, OwnHealthScreenController, SayRingCardiovascularController],
  providers: [HealthScreenService, MemberScreenLogin, MemberScreenGuard],
  exports: [HealthScreenService],
})
export class HealthScreenModule {}

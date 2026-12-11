import { CnCardiovascularController } from "./cn-cardiovascular.controller";
import { ContentModule } from "../content/content.module";
import { Module } from "@nestjs/common";
import { HealthScreenService } from "./health-screen.service";
import { AuthModule } from "../auth/auth.module";
import { ScreenLoginController,ScreenScanController,OwnHealthScreenController } from "./member-health-screen.controller";
import { MemberScreenLogin,MemberScreenGuard } from "./member-screen-login";
import { RingExperienceModule } from "../ring-experience/ring-experience.module";
import { SayRingCardiovascularShareController } from "./say-ring-cardiovascular-share.controller";
@Module({imports:[AuthModule, RingExperienceModule, ContentModule],controllers:[SayRingCardiovascularShareController,CnCardiovascularController,ScreenLoginController,ScreenScanController,OwnHealthScreenController], providers: [HealthScreenService,MemberScreenLogin,MemberScreenGuard], exports: [HealthScreenService] })
export class HealthScreenModule {}

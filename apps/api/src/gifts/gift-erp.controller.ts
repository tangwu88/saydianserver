import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { AdminRole, Prisma } from "@prisma/client";
import {
  giftErpConfigKey,
  giftErpCursorKey,
  parseGiftErpConfig,
} from "@saydian/app-contracts";
import { PrismaService } from "../common/prisma.service";
import { safeObject } from "../common/crypto";
import { AdminAuthGuard, AdminRoles } from "../admin/admin-auth";
import { CurrentAdmin } from "../common/request-context";
import { GiftNoStoreInterceptor } from "./gift.controller";

@Controller("api/saydian-app/admin/v1/commerce-gift-erp")
@UseGuards(AdminAuthGuard)
@AdminRoles(AdminRole.SUPER_ADMIN)
@UseInterceptors(GiftNoStoreInterceptor)
export class GiftErpController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async status() {
    const [setting, cursor, pending] = await Promise.all([
      this.prisma.appSetting.findUnique({ where: { key: giftErpConfigKey } }),
      this.prisma.appSetting.findUnique({ where: { key: giftErpCursorKey } }),
      this.prisma.appSetting.count({
        where: { key: { startsWith: "commerce_gift_erp_review_" } },
      }),
    ]);
    const state = safeObject(cursor?.value);
    return {
      config: setting?.value ?? {
        enabled: false,
        shopIds: [],
        startAt: new Date().toISOString(),
      },
      updatedAt: setting?.updatedAt.toISOString() ?? null,
      pendingReview: pending,
      lastCheckedAt: state.lastCheckedAt ?? null,
      lastError: state.lastError ?? "",
    };
  }
  @Put()
  async configure(
    @CurrentAdmin() admin: { id: string },
    @Body() input: unknown,
  ) {
    if (process.env.DEPLOYMENT_SITE === "us")
      throw new BadRequestException("仅中国站支持此功能");
    const body = safeObject(input);
    let config;
    try {
      config = parseGiftErpConfig(body);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (
      Object.keys(body).some(
        (key) =>
          !["enabled", "shopIds", "startAt", "expectedUpdatedAt"].includes(key),
      )
    )
      throw new BadRequestException("不支持的配置字段");
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${giftErpConfigKey}, 0))`;
      const old = await tx.appSetting.findUnique({
        where: { key: giftErpConfigKey },
      });
      if ((old?.updatedAt.toISOString() ?? null) !== body.expectedUpdatedAt)
        throw new ConflictException("配置已变化，请刷新重试");
      const previous = safeObject(old?.value);
      const cursor = await tx.appSetting.findUnique({
        where: { key: giftErpCursorKey },
      });
      if (
        cursor &&
        (previous.startAt !== config.startAt ||
          (previous.shopIds as number[]).some(
            (id) => !config.shopIds.includes(id),
          ))
      )
        throw new BadRequestException(
          "已监听的起始时间和店铺不能移除；可暂停或新增店铺，避免遗留冻结卡",
        );
      if (
        config.enabled &&
        (await tx.integrationConfig.findUnique({ where: { key: "jushuitan" } }))
          ?.state !== "CONFIGURED"
      )
        throw new BadRequestException("请先配置聚水潭集成");
      await tx.appSetting.upsert({
        where: { key: giftErpConfigKey },
        create: { key: giftErpConfigKey, public: false, value: config },
        update: { public: false, value: config },
      });
      await tx.auditLog.create({
        data: {
          actorType: "ADMIN",
          actorId: admin.id,
          action: "GIFT_ERP_CONFIG",
          entityType: "APP_SETTING",
          entityId: giftErpConfigKey,
          beforeJson: (old?.value ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          afterJson: config,
        },
      });
    });
    return this.status();
  }
  @Get("logs")
  async logs(@Query() query: Record<string, string>) {
    const page = Math.max(
      1,
      Math.min(10000, Number.parseInt(query.page || "1", 10) || 1),
    );
    const where = { action: { startsWith: "GIFT_ERP_" } };
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * 20,
        take: 20,
        select: {
          id: true,
          action: true,
          entityId: true,
          beforeJson: true,
          afterJson: true,
          createdAt: true,
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page };
  }
}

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
        where: {
          key: { startsWith: "commerce_gift_erp_review_" },
          value: { path: ["giftRelated"], equals: true },
        },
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
          ![
            "enabled",
            "allShops",
            "shopIds",
            "startAt",
            "expectedUpdatedAt",
          ].includes(key),
      )
    )
      throw new BadRequestException("不支持的配置字段");
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${giftErpConfigKey}, 0))`;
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
          (previous.allShops === true && config.allShops !== true) ||
          (!config.allShops &&
            (previous.shopIds as number[]).some(
              (id) => !config.shopIds.includes(id),
            )))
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
    const where: Prisma.AuditLogWhereInput = {
      OR: [
        {
          action: {
            in: [
              "GIFT_ERP_CONFIG",
              "GIFT_ERP_HOLD",
              "GIFT_ERP_RELEASE",
              "GIFT_ERP_VOID",
            ],
          },
        },
        {
          action: "GIFT_ERP_REVIEW",
          afterJson: { path: ["giftRelated"], equals: true },
        },
      ],
    };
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
  @Get("void-records")
  async voidRecords(@Query() query: Record<string, string>) {
    const page = Math.max(
      1,
      Math.min(10000, Number.parseInt(String(query.page || "1"), 10) || 1),
    );
    const q = String(query.q || "").trim();
    if (q.length > 80) throw new BadRequestException("查询内容最多80个字符");
    if (query.source && !["MANUAL", "ERP"].includes(query.source))
      throw new BadRequestException("作废来源无效");
    const actions =
      query.source === "MANUAL"
        ? ["GIFT_CARD_VOID"]
        : query.source === "ERP"
          ? ["GIFT_ERP_VOID"]
          : ["GIFT_CARD_VOID", "GIFT_ERP_VOID"];
    const where: Prisma.AuditLogWhereInput = {
      action: { in: actions },
      ...(q
        ? {
            OR: ["cardNo", "orderNo", "orderId", "asId", "caseKey"].map(
              (field) => ({ afterJson: { path: [field], string_contains: q } }),
            ),
          }
        : {}),
    };
    const [records, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * 20,
        take: 20,
        select: {
          id: true,
          action: true,
          entityId: true,
          actorId: true,
          actorType: true,
          beforeJson: true,
          afterJson: true,
          createdAt: true,
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const actorIds = [
      ...new Set(
        records
          .filter(
            (row) =>
              row.actorType === "ADMIN" &&
              /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
                row.actorId,
              ),
          )
          .map((row) => row.actorId),
      ),
    ];
    const admins = actorIds.length
      ? await this.prisma.adminUser.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, username: true, displayName: true },
        })
      : [];
    const byAdmin = new Map(
      admins.map((admin) => [admin.id, admin.displayName || admin.username]),
    );
    return {
      items: records.map((row) => {
        const after = safeObject(row.afterJson),
          before = safeObject(row.beforeJson),
          automatic = row.action === "GIFT_ERP_VOID";
        return {
          id: row.id,
          cardNo: String(after.cardNo || before.cardNo || ""),
          cardId: row.entityId,
          voidedAt: row.createdAt,
          source: automatic ? "ERP" : "MANUAL",
          reason: String(
            after.reason ||
              (automatic
                ? "聚水潭售后确认收货，自动作废兑换卡"
                : "管理员手动作废"),
          ),
          operatorName: automatic
            ? "系统自动"
            : byAdmin.get(row.actorId) || "管理员",
          operatorId: row.actorId,
          orderNo: String(after.orderNo || ""),
          erpOrderId: String(after.orderId || ""),
          afterSaleId: String(after.asId || ""),
          caseKey: String(after.caseKey || ""),
          beforeStatus: String(before.status || ""),
          afterStatus: String(after.status || "VOID"),
          receiptStatus: automatic ? String(after.goodStatus || "") : "",
          redeemedOrderPreserved: after.redeemedOrderPreserved === true,
        };
      }),
      total,
      page,
    };
  }
}

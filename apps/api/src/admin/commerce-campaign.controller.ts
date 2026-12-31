import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { AdminRole, Prisma } from "@prisma/client";
import { PrismaService } from "../common/prisma.service";
import { AdminAuthGuard, AdminRoles } from "./admin-auth";
import { AdminAuditInterceptor } from "./admin-audit.interceptor";

type Rule = {
  skuId: string;
  priceCents: number;
  minimum: number;
  maximum: number;
  quota: number;
};
type Form = { name: string; startsAt: string; endsAt: string; offers: Rule[]; version?: number };
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const integer = (n: unknown, min: number, max: number) =>
  Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max;

export function validateCampaign(input: Form, now: Date, editing = false) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const startsAt = new Date(input?.startsAt),
    endsAt = new Date(input?.endsAt);
  if (
    !name ||
    name.length > 80 ||
    !Number.isFinite(+startsAt) ||
    !Number.isFinite(+endsAt) ||
    endsAt <= startsAt ||
    (!editing && endsAt <= now)
  )
    throw new BadRequestException("请填写活动名称和有效的起止时间");
  if (
    !Array.isArray(input.offers) ||
    !input.offers.length ||
    input.offers.length > 200
  )
    throw new BadRequestException("每次活动请选择 1 至 200 个商品规格");
  const ids = new Set<string>();
  const offers = input.offers.map((r) => {
    if (
      !r ||
      !uuid.test(r.skuId) ||
      ids.has(r.skuId.toLowerCase()) ||
      !integer(r.priceCents, 1, 2147483647) ||
      !integer(r.minimum, 1, 99) ||
      !integer(r.maximum, r.minimum, 99) ||
      !integer(r.quota, r.minimum, 2147483647)
    )
      throw new BadRequestException(
        "请检查重复规格、活动价、活动库存及每单件数",
      );
    const skuId = r.skuId.toLowerCase();
    ids.add(skuId);
    return {
      skuId,
      priceCents: r.priceCents,
      minimum: r.minimum,
      maximum: r.maximum,
      quota: r.quota,
    };
  });
  return { name, startsAt, endsAt, offers };
}

const skuSelect = {
  id: true,
  erpSkuId: true,
  specification: true,
  salePriceCents: true,
  stock: true,
  product: { select: { name: true, displayName: true } },
} as const;

@ApiTags("admin-commerce-campaigns")
@Controller("api/saydian-app/admin/v1/commerce-campaigns")
@UseGuards(AdminAuthGuard)
@UseInterceptors(AdminAuditInterceptor)
@AdminRoles(AdminRole.SUPER_ADMIN, AdminRole.COMMERCE_OPERATIONS)
export class CommerceCampaignController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.commerceCampaign.findMany({
      orderBy: { createdAt: "desc" },
      include: { offers: { where: { enabled: true }, include: { sku: { select: skuSelect } } } },
    });
  }

  @Get("skus")
  search(@Query("q") q = "") {
    const contains = q.trim().slice(0, 100);
    return this.prisma.commerceSku.findMany({
      select: skuSelect,
      take: 50,
      orderBy: { id: "asc" },
      where: {
        enabled: true,
        product: { status: "PUBLISHED", localArchived: false },
        OR: [
          { erpSkuId: { contains } },
          { product: { displayName: { contains } } },
          { product: { name: { contains } } },
        ],
      },
    });
  }

  @Get("products")
  async products(@Query("q") q = "", @Query("page") page = "1") {
    const pageNumber = Number(page);
    const pageSize = 12;
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > Math.floor(2147483647 / pageSize))
      throw new BadRequestException("商品页码无效");
    const match = { contains: q.trim().slice(0, 100), mode: "insensitive" as const };
    const where: Prisma.CommerceProductWhereInput = {
      status: "PUBLISHED",
      localArchived: false,
      skus: { some: { enabled: true } },
    };
    if (match.contains) {
      where.OR = [
        { name: match }, { displayName: match }, { erpItemId: match },
        { skus: { some: { enabled: true, OR: [{ specification: match }, { erpSkuId: match }] } } },
      ];
    }
    const [total, items] = await this.prisma.$transaction([
      this.prisma.commerceProduct.count({ where }),
      this.prisma.commerceProduct.findMany({
        where, skip: (pageNumber - 1) * pageSize, take: pageSize,
        orderBy: [{ sort: "desc" }, { id: "asc" }],
        select: {
          id: true, name: true, displayName: true, erpItemId: true,
          skus: {
            where: { enabled: true }, orderBy: { erpSkuId: "asc" },
            select: { id: true, erpSkuId: true, specification: true, salePriceCents: true, stock: true },
          },
        },
      }),
    ]);
    return { items, total, pageSize };
  }

  @Post()
  create(@Body() input: Form) {
    return this.save(input);
  }

  @Patch(":id")
  edit(@Param("id", ParseUUIDPipe) id: string, @Body() input: Form) {
    return this.save(input, id);
  }

  @Post(":id/stop")
  async stop(@Param("id", ParseUUIDPipe) id: string) {
    const changed = await this.prisma.commerceCampaign.updateMany({
      where: { id },
      data: { enabled: false, version: { increment: 1 } },
    });
    if (!changed.count) throw new NotFoundException("活动不存在");
    return { id };
  }

  private save(input: Form, id?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        // Serialize schedule edits so two administrators cannot publish intersecting offers.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(2130074421)`;
        const now = new Date();
        const { name, startsAt, endsAt, offers } = validateCampaign(input, now, !!id);
        let willRun = endsAt > now;
        if (id) {
          const campaign = await tx.commerceCampaign.findUnique({ where: { id } });
          if (!campaign) throw new NotFoundException("活动不存在");
          // Older admin clients only support edits before the campaign starts.
          const legacyEdit = input.version === undefined && campaign.enabled && campaign.startsAt > now;
          if (!legacyEdit && input.version !== campaign.version)
            throw new ConflictException("活动已更新，请刷新活动列表后重新编辑");
          const changed = await tx.commerceCampaign.updateMany({
            where: { id, version: campaign.version },
            data: { name, startsAt, endsAt, version: { increment: 1 } },
          });
          if (!changed.count) throw new ConflictException("活动已更新，请刷新活动列表后重新编辑");
          willRun = willRun && campaign.enabled;
        }
        const skuIds = offers.map((o) => o.skuId);
        const skus = await tx.commerceSku.findMany({
          where: {
            id: { in: skuIds },
            enabled: true,
            product: { status: "PUBLISHED", localArchived: false },
          },
          select: { id: true, salePriceCents: true },
        });
        const prices = new Map(skus.map((s) => [s.id, s.salePriceCents]));
        const retained = id && !willRun
          ? await tx.commerceCampaignSku.findMany({
              where: { campaignId: id, enabled: true }, select: { skuId: true, priceCents: true },
            })
          : [];
        const previousPrices = new Map(retained.map(o => [o.skuId, o.priceCents]));
        if (
          offers.some(
            (o) => o.priceCents !== previousPrices.get(o.skuId) &&
              (!prices.has(o.skuId) || o.priceCents > prices.get(o.skuId)!),
          )
        )
          throw new BadRequestException(
            "请选择在售规格，活动价须小于或等于在售价",
          );
        const overlap = willRun && await tx.commerceCampaignSku.findFirst({
          where: {
            enabled: true,
            skuId: { in: skuIds },
            campaign: {
              ...(id ? { id: { not: id } } : {}),
              enabled: true,
              startsAt: { lt: endsAt },
              endsAt: { gt: startsAt > now ? startsAt : now },
            },
          },
        });
        if (overlap)
          throw new ConflictException("已有活动在同一时段使用所选规格");
        if (!id)
          return tx.commerceCampaign.create({
            data: { name, startsAt, endsAt, offers: { create: offers } },
          });
        // Retired rules remain addressable by orders that may be cancelled later.
        await tx.commerceCampaignSku.updateMany({
          where: { campaignId: id, enabled: true, skuId: { notIn: skuIds } },
          data: { enabled: false },
        });
        // Update rules in place, checking the latest occupied quantity under the row lock.
        const written = await tx.$executeRaw`
          INSERT INTO "CommerceCampaignSku" AS existing
            ("id", "campaignId", "skuId", "priceCents", "minimum", "maximum", "quota")
          SELECT gen_random_uuid(), ${id}::uuid, r."skuId", r."priceCents", r.minimum, r.maximum, r.quota
          FROM jsonb_to_recordset(${JSON.stringify(offers)}::jsonb)
            AS r("skuId" uuid, "priceCents" integer, minimum integer, maximum integer, quota integer)
          ORDER BY r."skuId"
          ON CONFLICT ("campaignId", "skuId") DO UPDATE SET
            "priceCents" = EXCLUDED."priceCents", "minimum" = EXCLUDED."minimum",
            "maximum" = EXCLUDED."maximum", "quota" = EXCLUDED."quota", "enabled" = true
          WHERE existing."used" <= EXCLUDED."quota"
        `;
        if (written !== offers.length)
          throw new ConflictException("活动总库存不能低于该规格已占用的件数，请刷新后核对");
        return { id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

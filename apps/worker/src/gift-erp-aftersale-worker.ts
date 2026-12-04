import { Prisma, PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { applyGiftErpCase } from "@saydian/commerce-domain";
import {
  giftErpCardNo,
  giftErpPhase,
  giftErpVersion,
  giftErpConfigKey,
  giftErpCursorKey,
  giftErpCasePrefix,
  parseGiftErpConfig,
  jushuitanWorkerEnabled,
  businessWritesPaused,
} from "@saydian/app-contracts";
import { resolveWorkerSecrets } from "./integration-secrets";

type Row = Record<string, any>;
export const giftErpObject = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const list = (v: unknown): Row[] => {
  if (
    !Array.isArray(v) ||
    v.some((x) => !x || typeof x !== "object" || Array.isArray(x))
  )
    throw new Error("ERP 返回列表无效");
  return v;
};
type Call = (path: string, biz: Row) => Promise<Row | Row[]>;
const dateCst = (date: Date) =>
  new Date(date.valueOf() + 8 * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

/** A serial must be proven against the original shipped line, never inferred from SKU alone. */
export async function matchGiftErpCards(
  sale: Row,
  call: Call,
  onCardMatched: (cardNo: string) => void = () => {},
): Promise<string[]> {
  const items = list(sale.items);
  if (
    !items.length ||
    items.length > 20 ||
    new Set(items.map((x) => x.sku_id)).size !== items.length ||
    items.some((x) => !x.sku_id || !Number.isSafeInteger(x.qty) || x.qty <= 0)
  )
    throw new Error("售后明细不完整或同规格多行，需人工核对");
  const outs: Row[] = [];
  for (const archive of [false, true]) {
    let complete = false;
    for (let page = 1; page <= 10; page++) {
      const result = giftErpObject(
        await call("/open/orders/out/simple/query", {
          shop_id: Number(sale.shop_id),
          ...(Number(sale.shop_id) === 0 ? { is_offline_shop: true } : {}),
          o_ids: [Number(sale.o_id)],
          page_index: page,
          page_size: 50,
          archive,
        }),
      );
      outs.push(
        ...list(result.datas).filter(
          (x) =>
            String(x.shop_id) === String(sale.shop_id) &&
            String(x.o_id) === String(sale.o_id) &&
            ["Confirmed", "Archive"].includes(x.status) &&
            x.order_type === "普通订单",
        ),
      );
      if (result.has_next === false) {
        complete = true;
        break;
      }
      if (result.has_next !== true) throw new Error("出库分页信息缺失");
    }
    if (!complete) throw new Error("出库明细过多，未自动处理");
  }
  const shipments = [
    ...new Map(outs.map((x) => [String(x.io_id), x])).values(),
  ];
  const explicit = sale.sns === undefined ? [] : list(sale.sns);
  if (explicit.some((x) => !items.some((item) => item.sku_id === x.sku_id)))
    throw new Error("售后唯一码与明细不一致");
  const selected: Array<{ sn: string; skuId: string; ioId: string }> = [];
  for (const item of items) {
    const shipped = shipments.filter((out) =>
      list(out.items).some(
        (line) =>
          line.sku_id === item.sku_id &&
          (!item.outer_oi_id || line.outer_oi_id === item.outer_oi_id),
      ),
    );
    const all = shipped.flatMap((out) =>
      list(out.sns)
        .filter((sn) => sn.sku_id === item.sku_id && !sn.is_pack_sn)
        .map((sn) => ({
          sn: String(sn.sn || ""),
          skuId: item.sku_id,
          ioId: String(out.io_id),
        })),
    );
    const specified = explicit.filter((x) => x.sku_id === item.sku_id);
    const chosen = specified.length
      ? all.filter((x) => specified.some((s) => s.sn === x.sn))
      : all;
    if (
      chosen.length !== item.qty ||
      new Set(chosen.map((x) => x.sn)).size !== chosen.length ||
      (specified.length &&
        (specified.length !== item.qty ||
          specified.some((s) => !chosen.some((x) => x.sn === s.sn))))
    )
      throw new Error("无法确定本次售后对应的唯一码，未按整单冻结");
    // Without explicit returned serials, an entire SKU line must be returned.
    if (
      !specified.length &&
      shipped.reduce(
        (n, out) =>
          n +
          list(out.items)
            .filter((line) => line.sku_id === item.sku_id)
            .reduce((m, line) => m + Number(line.qty), 0),
        0,
      ) !== item.qty
    )
      throw new Error("部分数量售后缺少明确唯一码");
    selected.push(...chosen);
  }
  if (selected.length > 20) throw new Error("本次售后唯一码超过自动处理上限");
  const cardNos: string[] = [];
  for (const serial of selected) {
    const rawTracking = await call("/open/jushuitan/skusn/query", {
      sku_sns: [serial.sn],
      page_index: 1,
      page_size: 50,
    });
    // The website's existing tenant wraps tracking rows inside data.data.
    const hits = list(
      Array.isArray(rawTracking)
        ? rawTracking
        : giftErpObject(rawTracking).data,
    ).filter((x) => x.sku_sn === serial.sn);
    if (hits.length !== 1) throw new Error("唯一码记录缺失或不唯一");
    const hit = hits[0]!;
    const returnedSerial =
      hit.status === "Pack" &&
      Number.isSafeInteger(Number(hit.io_id)) &&
      Number(hit.io_id) > 0 &&
      explicit.some(
        (sn) => sn.sn === serial.sn && sn.sku_id === serial.skuId,
      ) &&
      (giftErpPhase(sale) === "VOID" ||
        (giftErpPhase(sale) === "HOLD" &&
          ["BUYER_RETURNED_GOODS", "OuterConfirming"].includes(
            String(sale.good_status),
          )));
    if (
      hit.type !== "SerialNumber" ||
      String(hit.o_id) !== String(sale.o_id) ||
      String(hit.shop_id) !== String(sale.shop_id) ||
      (String(hit.io_id) !== serial.ioId && !returnedSerial) ||
      hit.sku_id !== serial.skuId
    )
      throw new Error("唯一码与原订单出库关系未核实");
    const cardNo = giftErpCardNo(hit.remark);
    if (!cardNo) throw new Error("唯一码备注不是完整兑换卡号");
    onCardMatched(cardNo);
    cardNos.push(cardNo);
  }
  if (new Set(cardNos).size !== cardNos.length)
    throw new Error("多个唯一码指向同一卡号，需人工核对");
  return cardNos.sort();
}

export class GiftErpAfterSaleWorker {
  private nextAt = 0;
  constructor(
    private readonly prisma: PrismaClient,
    private readonly request: typeof fetch = fetch,
  ) {}
  async runOnce(): Promise<void> {
    if (
      Date.now() < this.nextAt ||
      !jushuitanWorkerEnabled(process.env) ||
      businessWritesPaused(process.env) ||
      process.env.DEPLOYMENT_SITE === "us"
    )
      return;
    this.nextAt = Date.now() + 60_000;
    const setting = await this.prisma.appSetting.findUnique({
      where: { key: giftErpConfigKey },
    });
    if (!setting || giftErpObject(setting.value).enabled !== true) return;
    const config = parseGiftErpConfig(setting.value);
    const integration = await this.prisma.integrationConfig.findUnique({
      where: { key: "jushuitan" },
    });
    if (integration?.state !== "CONFIGURED") return;
    const secrets = await resolveWorkerSecrets(this.prisma, "jushuitan", {
      appKey: "JUSHUITAN_APP_KEY",
      appSecret: "JUSHUITAN_APP_SECRET",
      accessToken: "JUSHUITAN_ACCESS_TOKEN",
    });
    if (!secrets.appKey || !secrets.appSecret || !secrets.accessToken) return;
    const owner = randomUUID();
    let cursor = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${giftErpCursorKey}, 0))`;
      const old = giftErpObject(
        (await tx.appSetting.findUnique({ where: { key: giftErpCursorKey } }))
          ?.value,
      );
      if (Number(old.leaseUntil || 0) > Date.now()) return null;
      const value = { ...old, owner, leaseUntil: Date.now() + 120_000 };
      await tx.appSetting.upsert({
        where: { key: giftErpCursorKey },
        create: { key: giftErpCursorKey, public: false, value },
        update: { value, public: false },
      });
      return value as Row;
    });
    if (!cursor) return;
    const heartbeat = async () => {
      const current = await this.prisma.appSetting.findUnique({
        where: { key: giftErpConfigKey },
      });
      if (
        current?.updatedAt.toISOString() !== setting.updatedAt.toISOString() ||
        !jushuitanWorkerEnabled(process.env) ||
        businessWritesPaused(process.env)
      )
        throw new Error("监听设置已改变，本轮停止");
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT key FROM "AppSetting" WHERE key = ${giftErpCursorKey} FOR UPDATE`;
        const active = giftErpObject(
          (await tx.appSetting.findUnique({ where: { key: giftErpCursorKey } }))
            ?.value,
        );
        if (active.owner !== owner) throw new Error("同步租约已变化");
        await tx.appSetting.update({
          where: { key: giftErpCursorKey },
          data: { value: { ...active, leaseUntil: Date.now() + 120_000 } },
        });
      });
    };
    const call: Call = async (path, biz) => {
      await heartbeat();
      const params: Record<string, string> = {
        app_key: secrets.appKey!,
        access_token: secrets.accessToken!,
        timestamp: String(Math.floor(Date.now() / 1000)),
        charset: "utf-8",
        version: "2",
        biz: JSON.stringify(biz),
      };
      params.sign = createHash("md5")
        .update(
          secrets.appSecret! +
            Object.keys(params)
              .sort()
              .map((key) => key + params[key])
              .join(""),
        )
        .digest("hex");
      try {
        const response = await this.request(
          "https://openapi.jushuitan.com" + path,
          {
            method: "POST",
            redirect: "error",
            headers: {
              "content-type": "application/x-www-form-urlencoded;charset=utf-8",
            },
            body: new URLSearchParams(params),
            signal: AbortSignal.timeout(20_000),
          },
        );
        const text = await response.text();
        if (text.length > 2_000_000) throw new Error("ERP 响应过大");
        const result = giftErpObject(JSON.parse(text));
        if (
          !response.ok ||
          Number(result.code) !== 0 ||
          result.issuccess === false ||
          result.data === undefined
        )
          throw new Error("ERP 查询失败，请检查令牌与接口权限");
        return result.data;
      } catch {
        throw new Error("ERP 查询失败，请检查令牌与接口权限");
      }
    };
    try {
      const buckets: Array<{
        shopId: number | null;
        archive: boolean;
        key: string;
      }> = config.allShops
        ? [false, true].flatMap((archive) => [
            { shopId: null, archive, key: `all_${archive}` },
            { shopId: 0, archive, key: `offline_${archive}` },
          ])
        : config.shopIds.flatMap((shopId) =>
            [false, true].map((archive) => ({
              shopId,
              archive,
              key: `${shopId}_${archive}`,
            })),
          );
      const bucket = buckets[Number(cursor.turn || 0) % buckets.length]!;
      const cursors = giftErpObject(cursor.cursors);
      const start = Number(cursors[bucket.key] || 0);
      const windows = giftErpObject(cursor.windows);
      const begin = Date.parse(String(windows[bucket.key] || config.startAt));
      const end = Math.min(begin + 6 * 86400_000, Date.now());
      const result = giftErpObject(
        await call("/open/refund/single/query", {
          ...(bucket.shopId === null ? {} : { shop_id: bucket.shopId }),
          ...(bucket.shopId === 0 ? { is_offline_shop: true } : {}),
          page_index: 1,
          page_size: 10,
          is_get_total: false,
          archive: bucket.archive,
          ...(start
            ? { start_ts: start }
            : {
                start_ts: 1,
                modified_begin: dateCst(new Date(begin)),
                modified_end: dateCst(new Date(end)),
              }),
        }),
      );
      const rows =
        result.datas == null &&
        result.has_next === false &&
        result.data_count === 0
          ? []
          : list(result.datas);
      let max = start;
      for (const row of rows) {
        if (
          !Number.isSafeInteger(row.shop_id) ||
          row.shop_id < 0 ||
          (bucket.shopId !== null && row.shop_id !== bucket.shopId)
        )
          throw new Error("售后返回店铺不一致");
        const version = giftErpVersion(row);
        max = Math.max(max, Number(version));
        const modifiedText = String(row.modified || "");
        const modified = Date.parse(
          /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(modifiedText)
            ? modifiedText.replace(" ", "T") + "+08:00"
            : modifiedText,
        );
        if (!Number.isFinite(modified))
          throw new Error("售后修改时间缺失，未推进同步");
        if (modified < Date.parse(config.startAt)) continue;
        await this.process(
          row,
          call,
          heartbeat,
          bucket.archive,
          setting.updatedAt,
          owner,
        );
      }
      // Explicit manual cases are retried from fresh source, not a browser-supplied payload.
      const retry = await this.prisma.appSetting.findMany({
        where: { key: { startsWith: "commerce_gift_erp_review_" } },
        orderBy: { updatedAt: "asc" },
        take: 2,
      });
      for (const pending of retry) {
        const value = giftErpObject(pending.value);
        if (!config.allShops && !config.shopIds.includes(Number(value.shopId)))
          continue;
        const data = giftErpObject(
          await call("/open/refund/single/query", {
            shop_id: Number(value.shopId),
            ...(Number(value.shopId) === 0 ? { is_offline_shop: true } : {}),
            as_ids: [Number(value.asId)],
            page_index: 1,
            page_size: 50,
            archive: value.archive === true,
          }),
        );
        const fresh = (
          data.datas == null && data.has_next === false && data.data_count === 0
            ? []
            : list(data.datas)
        ).filter(
          (row) =>
            String(row.as_id) === String(value.asId) &&
            Number(row.shop_id) === Number(value.shopId),
        );
        for (const row of fresh)
          await this.process(
            row,
            call,
            heartbeat,
            value.archive === true,
            setting.updatedAt,
            owner,
          );
        if (!fresh.length)
          await this.prisma.appSetting.update({
            where: { key: pending.key },
            data: { value: { ...value, archive: value.archive !== true } },
          });
      }
      await heartbeat();
      cursor = {
        ...cursor,
        cursors: { ...cursors, [bucket.key]: max },
        windows: {
          ...windows,
          [bucket.key]: new Date(
            !max && end < Date.now() - 60000 ? end - 1000 : begin,
          ).toISOString(),
        },
        turn: Number(cursor.turn || 0) + 1,
        lastCheckedAt: new Date().toISOString(),
        lastError: "",
        leaseUntil: 0,
      };
      await this.finish(owner, cursor);
    } catch {
      await this.finish(owner, {
        ...cursor,
        lastError: "同步未完成，请检查接口权限、令牌、监听时间和人工核对日志",
        lastCheckedAt: new Date().toISOString(),
        leaseUntil: 0,
      });
    }
  }
  private async finish(owner: string, value: Row) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT key FROM "AppSetting" WHERE key = ${giftErpCursorKey} FOR UPDATE`;
      const active = giftErpObject(
        (await tx.appSetting.findUnique({ where: { key: giftErpCursorKey } }))
          ?.value,
      );
      if (active.owner === owner)
        await tx.appSetting.update({
          where: { key: giftErpCursorKey },
          data: { value: value as Prisma.InputJsonObject },
        });
    });
  }
  private async process(
    row: Row,
    call: Call,
    heartbeat: () => Promise<void>,
    archive: boolean,
    configuredAt: Date,
    owner: string,
  ) {
    if (
      !Number.isSafeInteger(Number(row.as_id)) ||
      Number(row.as_id) <= 0 ||
      !Number.isSafeInteger(Number(row.o_id)) ||
      Number(row.o_id) <= 0
    )
      throw new Error("售后缺少可信订单标识");
    const caseKey = `${row.shop_id}_${row.as_id}`;
    const reviewKey = "commerce_gift_erp_review_" + caseKey;
    const version = giftErpVersion(row);
    const prior = giftErpObject(
      (
        await this.prisma.appSetting.findUnique({
          where: { key: giftErpCasePrefix + caseKey },
        })
      )?.value,
    );
    if (prior.version && BigInt(prior.version) >= BigInt(version)) return;
    const phase = giftErpPhase(row);
    const candidates = new Set<string>(
      Array.isArray(prior.cardNos)
        ? prior.cardNos.filter((n: unknown) => giftErpCardNo(n))
        : [],
    );
    const rememberCard = (cardNo: string) => {
      candidates.add(cardNo);
    };
    const fingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          orderId: String(row.o_id),
          items: row.items
            ?.map((x: Row) => [x.sku_id, x.outer_oi_id, x.qty])
            .sort(),
        }),
      )
      .digest("hex");
    try {
      if (phase === "REVIEW") {
        if (!candidates.size) {
          try {
            await matchGiftErpCards(row, call, rememberCard);
          } catch {
            /* Only establish a link; never mutate an unknown-status case. */
          }
        }
        throw new Error("售后类型或状态需要人工核对，不自动解冻");
      }
      if (prior.phase === "VOID" && phase !== "VOID")
        throw new Error("已作废卡的售后状态又有变化，需人工核对，不自动恢复");
      if (prior.fingerprint && prior.fingerprint !== fingerprint)
        throw new Error("售后原单或明细发生变化，保留冻结待核对");
      const cardNos = prior.cardNos?.length
        ? prior.cardNos
        : phase === "RELEASE"
          ? []
          : await matchGiftErpCards(row, call, rememberCard);
      if (!cardNos.length && phase === "RELEASE") {
        await this.prisma.appSetting.deleteMany({ where: { key: reviewKey } });
        return;
      }
      await heartbeat();
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT key FROM "AppSetting" WHERE key = ${giftErpConfigKey} FOR SHARE`;
        const config = await tx.appSetting.findUnique({
          where: { key: giftErpConfigKey },
        });
        if (
          config?.updatedAt.toISOString() !== configuredAt.toISOString() ||
          businessWritesPaused(process.env)
        )
          throw new Error("监听已暂停");
        await tx.$queryRaw`SELECT key FROM "AppSetting" WHERE key = ${giftErpCursorKey} FOR UPDATE`;
        if (
          giftErpObject(
            (
              await tx.appSetting.findUnique({
                where: { key: giftErpCursorKey },
              })
            )?.value,
          ).owner !== owner
        )
          throw new Error("同步租约已变化");
        await applyGiftErpCase(tx, {
          caseKey,
          version,
          phase,
          cardNos,
          evidence: {
            shopId: Number(row.shop_id),
            asId: String(row.as_id),
            orderId: String(row.o_id),
            orderNo: String(row.so_id || ""),
            fingerprint,
            erpStatus: String(row.status),
            shopStatus: String(row.shop_status || ""),
            goodStatus: String(row.good_status || ""),
          },
        });
        await tx.appSetting.deleteMany({ where: { key: reviewKey } });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "匹配失败";
      await heartbeat();
      const linkedCards = candidates.size
        ? await this.prisma.commerceGiftCard.findMany({
            where: { cardNo: { in: [...candidates] } },
            select: { cardNo: true },
            take: 20,
          })
        : [];
      const cardNos = linkedCards.map((card) => card.cardNo).sort();
      await this.prisma.$transaction(async (tx) => {
        const old = giftErpObject(
          (await tx.appSetting.findUnique({ where: { key: reviewKey } }))
            ?.value,
        );
        const value = {
          shopId: Number(row.shop_id),
          asId: String(row.as_id),
          version,
          message,
          archive,
          giftRelated: cardNos.length > 0,
          cardNos,
          orderId: String(row.o_id),
          orderNo: String(row.so_id || ""),
        };
        await tx.appSetting.upsert({
          where: { key: reviewKey },
          create: { key: reviewKey, public: false, value },
          update: { value },
        });
        if (
          old.version !== version ||
          old.message !== message ||
          old.giftRelated !== value.giftRelated ||
          JSON.stringify(old.cardNos) !== JSON.stringify(cardNos)
        )
          await tx.auditLog.create({
            data: {
              actorType: "SYSTEM",
              actorId: "gift-erp-aftersale",
              action: "GIFT_ERP_REVIEW",
              entityType: "ERP_AFTER_SALE",
              entityId: caseKey,
              afterJson: value,
            },
          });
      });
    }
  }
}

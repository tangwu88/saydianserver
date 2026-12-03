import { Prisma } from "@prisma/client";

type Phase = "HOLD" | "VOID" | "RELEASE";
type Claim = { phase: Phase; version: string };
type CardState = { previousStatus: string; claims: Record<string, Claim> };
export function giftErpTransition(
  state: CardState,
  key: string,
  phase: Phase,
  version: string,
) {
  const old = state.claims[key];
  if (old && (BigInt(old.version) >= BigInt(version) || old.phase === "VOID"))
    return null;
  const claims = { ...state.claims, [key]: { phase, version } };
  const status = Object.values(claims).some((c) => c.phase === "VOID")
    ? "VOID"
    : Object.values(claims).some((c) => c.phase === "HOLD")
      ? "FROZEN"
      : state.previousStatus;
  return { state: { ...state, claims }, status };
}

/** Every redemption and administrative mutation locks this same card row. */
export async function applyGiftErpCase(
  tx: Prisma.TransactionClient,
  input: {
    caseKey: string;
    version: string;
    phase: Phase;
    cardNos: string[];
    evidence: Prisma.InputJsonObject;
  },
) {
  const eventKey = "commerce_gift_erp_case_" + input.caseKey;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${eventKey}, 0))`;
  const old = (await tx.appSetting.findUnique({ where: { key: eventKey } }))
    ?.value as unknown as
    { version: string; phase: Phase; cardNos: string[] } | undefined;
  if (old && BigInt(old.version) >= BigInt(input.version)) return;
  if (old?.phase === "VOID") return;
  const cardNos = old?.cardNos.length
    ? old.cardNos
    : [...new Set(input.cardNos)].sort();
  if (!cardNos.length) throw new Error("未匹配到兑换卡");
  if (
    old &&
    input.phase !== "RELEASE" &&
    JSON.stringify([...cardNos].sort()) !==
      JSON.stringify([...new Set(input.cardNos)].sort())
  )
    throw new Error("唯一码与卡号关系已变化，需人工核对");
  for (const cardNo of [...cardNos].sort()) {
    await tx.$queryRaw`SELECT id FROM "CommerceGiftCard" WHERE "cardNo" = ${cardNo} FOR UPDATE`;
    const card = await tx.commerceGiftCard.findUnique({ where: { cardNo } });
    if (!card) throw new Error("匹配的兑换卡不存在，整单未处理");
    const key = "commerce_gift_erp_card_" + card.id;
    const stored = (await tx.appSetting.findUnique({ where: { key } }))
      ?.value as unknown as CardState | undefined;
    if (
      stored &&
      card.status !==
        (Object.values(stored.claims).some((c) => c.phase === "VOID")
          ? "VOID"
          : Object.values(stored.claims).some((c) => c.phase === "HOLD")
            ? "FROZEN"
            : stored.previousStatus)
    )
      throw new Error("卡片已人工变更，需核对");
    if (!stored && !["DRAFT", "ACTIVE", "REDEEMED"].includes(card.status))
      throw new Error("卡片当前状态不适合自动处理");
    const next = giftErpTransition(
      stored ?? { previousStatus: card.status, claims: {} },
      input.caseKey,
      input.phase,
      input.version,
    );
    if (!next) continue;
    await tx.appSetting.upsert({
      where: { key },
      create: { key, public: false, value: next.state },
      update: { public: false, value: next.state },
    });
    if (card.status !== next.status)
      await tx.commerceGiftCard.update({
        where: { id: card.id },
        data: { status: next.status, version: { increment: 1 } },
      });
    await tx.auditLog.create({
      data: {
        actorType: "SYSTEM",
        actorId: "gift-erp-aftersale",
        action: "GIFT_ERP_" + input.phase,
        entityType: "COMMERCE_GIFT_CARD",
        entityId: card.id,
        beforeJson: { status: card.status },
        afterJson: {
          status: next.status,
          cardNo,
          caseKey: input.caseKey,
          sourceVersion: input.version,
          ...input.evidence,
          reason:
            input.phase === "VOID"
              ? "聚水潭售后确认收货，自动作废兑换卡"
              : input.phase === "HOLD"
                ? "聚水潭售后申请，暂时冻结兑换卡"
                : "售后未收货且已撤销或驳回，解除本单冻结",
          redeemedOrderPreserved:
            card.status === "REDEEMED" || stored?.previousStatus === "REDEEMED",
        },
      },
    });
  }
  const value = {
    version: input.version,
    phase: input.phase,
    cardNos,
    ...input.evidence,
  };
  await tx.appSetting.upsert({
    where: { key: eventKey },
    create: { key: eventKey, public: false, value },
    update: { public: false, value },
  });
}

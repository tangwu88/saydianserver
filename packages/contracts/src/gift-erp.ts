export const giftErpConfigKey = "commerce_gift_erp_aftersale";
export const giftErpCursorKey = "commerce_gift_erp_cursor";
export const giftErpCasePrefix = "commerce_gift_erp_case_";
export const giftErpCardPrefix = "commerce_gift_erp_card_";
export type GiftErpPhase = "HOLD" | "VOID" | "RELEASE" | "REVIEW";
export function giftErpPhase(row: Record<string, unknown>): GiftErpPhase {
  // The business trigger is confirmed receipt, independent of ERP/platform status.
  if (row.good_status === "SELLER_RECEIVED") return "VOID";
  if (
    ["CLOSED", "SELLER_REFUSE_BUYER"].includes(String(row.shop_status)) ||
    row.status === "Cancelled"
  )
    return "RELEASE";
  if (
    [
      "BUYER_NOT_RECEIVED",
      "BUYER_RECEIVED",
      "BUYER_RETURNED_GOODS",
      "OuterConfirming",
      "OuterCanceling",
    ].includes(String(row.good_status)) ||
    [
      "WAIT_SELLER_AGREE",
      "WAIT_BUYER_RETURN_GOODS",
      "WAIT_SELLER_CONFIRM_GOODS",
    ].includes(String(row.shop_status)) ||
    ["WaitConfirm", "Confirmed"].includes(String(row.status))
  )
    return "HOLD";
  // ERP Confirmed and platform SUCCESS alone are not receipt evidence.
  return "REVIEW";
}
export function giftErpCardNo(remark: unknown): string | null {
  if (typeof remark !== "string") return null;
  const match = /^(?:兑换卡号\s*[:：]\s*)?(8\d{7})$/.exec(remark.trim());
  return match?.[1] ?? null;
}
export function giftErpVersion(row: Record<string, unknown>): string {
  const text = String(row.ts ?? "");
  if (
    !/^\d+$/.test(text) ||
    !Number.isSafeInteger(Number(text)) ||
    Number(text) <= 0
  )
    throw new Error("ERP 行版本缺失或超出安全范围，未推进同步");
  return BigInt(text).toString();
}
export type GiftErpConfig = {
  enabled: boolean;
  allShops?: boolean;
  shopIds: number[];
  startAt: string;
};
export function parseGiftErpConfig(input: unknown): GiftErpConfig {
  const body = input as Partial<GiftErpConfig> | null;
  if (
    !body ||
    typeof body.enabled !== "boolean" ||
    (body.allShops !== undefined && typeof body.allShops !== "boolean") ||
    !Array.isArray(body.shopIds) ||
    body.shopIds.length > 20 ||
    body.shopIds.some((x) => !Number.isSafeInteger(x) || x <= 0)
  )
    throw new Error("请填写有效的店铺编号，最多 20 个");
  const shopIds = [...new Set(body.shopIds)];
  if (
    typeof body.startAt !== "string" ||
    !Number.isFinite(Date.parse(body.startAt)) ||
    Date.parse(body.startAt) > Date.now()
  )
    throw new Error("请填写有效的监听起始时间，不能晚于当前时间");
  if (body.enabled && !body.allShops && !shopIds.length)
    throw new Error("启用前至少配置一个店铺");
  return {
    enabled: body.enabled,
    ...(body.allShops === true ? { allShops: true } : {}),
    shopIds,
    startAt: new Date(body.startAt).toISOString(),
  };
}

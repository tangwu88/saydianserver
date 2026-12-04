import { describe, expect, it } from "vitest";
import {
  giftErpCardNo,
  giftErpPhase,
  giftErpVersion,
  parseGiftErpConfig,
} from "./gift-erp";
describe("ERP refund to gift policy", () => {
  it.each([
    "WAIT_SELLER_AGREE",
    "WAIT_BUYER_RETURN_GOODS",
    "WAIT_SELLER_CONFIRM_GOODS",
  ])("freezes during %s", (shop_status) =>
    expect(
      giftErpPhase({ type: "普通退货", status: "Confirmed", shop_status }),
    ).toBe("HOLD"),
  );
  it("voids on confirmed receipt regardless of platform or ERP status", () => {
    expect(
      giftErpPhase({
        type: "仅退款",
        status: "Confirmed",
        shop_status: "SUCCESS",
        good_status: "BUYER_RETURNED_GOODS",
      }),
    ).toBe("HOLD");
    for (const shop_status of [
      "WAIT_BUYER_RETURN_GOODS",
      "CLOSED",
      "SELLER_REFUSE_BUYER",
      "SYNC_SUCCESS",
      "",
      "unexpected",
    ])
      expect(
        giftErpPhase({
          type: "仅退款",
          status: "Confirmed",
          good_status: "SELLER_RECEIVED",
          shop_status,
        }),
      ).toBe("VOID");
  });
  it.each(["CLOSED", "SELLER_REFUSE_BUYER"])(
    "releases only this case on %s",
    (shop_status) =>
      expect(
        giftErpPhase({ type: "普通退货", status: "WaitConfirm", shop_status }),
      ).toBe("RELEASE"),
  );
  it.each(["换货", "维修", "补发", "其它"])(
    "uses receipt rather than generic confirmation for %s",
    (type) =>
      expect(
        giftErpPhase({ type, status: "Confirmed", shop_status: "SUCCESS" }),
      ).toBe("HOLD"),
  );
  it("does not let unrelated ERP statuses override confirmed receipt", () => {
    for (const status of ["Merged", "Split", "Cancelled", "Unknown"])
      expect(
        giftErpPhase({
          type: "普通退货",
          status,
          shop_status: "SUCCESS",
          good_status: "SELLER_RECEIVED",
        }),
      ).toBe("VOID");
    expect(giftErpPhase({ type: "普通退货", status: "Cancelled" })).toBe(
      "RELEASE",
    );
  });
  it("accepts only an entire printed card number or explicit label", () => {
    expect(giftErpCardNo("80100611")).toBe("80100611");
    expect(giftErpCardNo(" 兑换卡号：80100611 ")).toBe("80100611");
    for (const input of [
      null,
      "MAC:80:10:06:11:22:33",
      "80100611 80100612",
      "订单80100611",
      "801006110",
      80100611,
    ])
      expect(giftErpCardNo(input)).toBeNull();
  });
  it("rejects missing or unsafe source versions", () => {
    expect(giftErpVersion({ ts: "000123" })).toBe("123");
    for (const ts of [undefined, "", "0", -1, "9007199254740992", "abc"])
      expect(() => giftErpVersion({ ts })).toThrow();
  });
  it("requires an explicit shop allowlist and start date", () => {
    expect(
      parseGiftErpConfig({
        enabled: true,
        shopIds: [1, 1, 2],
        startAt: "2026-01-01T00:00:00Z",
      }).shopIds,
    ).toEqual([1, 2]);
    for (const shopIds of [[], [0], ["1"], [-1], [1.5]])
      expect(() =>
        parseGiftErpConfig({
          enabled: true,
          shopIds,
          startAt: "2026-01-01T00:00:00Z",
        }),
      ).toThrow();
  });
  it("allows explicit all-shop scope without a numbered allowlist and keeps legacy defaults", () => {
    const startAt = "2026-01-01T00:00:00Z";
    expect(
      parseGiftErpConfig({
        enabled: true,
        allShops: true,
        shopIds: [],
        startAt,
      }),
    ).toMatchObject({ allShops: true, shopIds: [] });
    expect(
      parseGiftErpConfig({ enabled: true, shopIds: [3], startAt }).allShops,
    ).toBeUndefined();
    for (const allShops of ["true", 1, null])
      expect(() =>
        parseGiftErpConfig({ enabled: true, allShops, shopIds: [3], startAt }),
      ).toThrow();
  });
});

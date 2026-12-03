import { describe, expect, it } from "vitest";
import { giftErpTransition } from "./gift-erp";
describe("per-case gift freeze state", () => {
  it("never unfreezes a card while another case is active", () => {
    const a = giftErpTransition(
      { previousStatus: "ACTIVE", claims: {} },
      "A",
      "HOLD",
      "1",
    )!;
    const b = giftErpTransition(a.state, "B", "HOLD", "2")!;
    const released = giftErpTransition(b.state, "A", "RELEASE", "3")!;
    expect(released.status).toBe("FROZEN");
    expect(giftErpTransition(released.state, "B", "RELEASE", "4")!.status).toBe(
      "ACTIVE",
    );
  });
  it.each(["DRAFT", "ACTIVE", "REDEEMED"])(
    "restores prior %s and makes success irreversible",
    (previousStatus) => {
      const held = giftErpTransition(
        { previousStatus, claims: {} },
        "A",
        "HOLD",
        "10",
      )!;
      expect(held.status).toBe("FROZEN");
      expect(giftErpTransition(held.state, "A", "RELEASE", "11")!.status).toBe(
        previousStatus,
      );
      const done = giftErpTransition(held.state, "A", "VOID", "12")!;
      expect(done.status).toBe("VOID");
      expect(giftErpTransition(done.state, "A", "RELEASE", "13")).toBeNull();
    },
  );
  it("ignores duplicate and out-of-order versions", () => {
    const held = giftErpTransition(
      { previousStatus: "ACTIVE", claims: {} },
      "A",
      "HOLD",
      "10",
    )!;
    expect(giftErpTransition(held.state, "A", "VOID", "9")).toBeNull();
    expect(giftErpTransition(held.state, "A", "RELEASE", "10")).toBeNull();
  });
});

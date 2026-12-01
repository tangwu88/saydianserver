import { expect, it } from "vitest";
import { parseSupportConfig, supportFirstReply } from "./support-content";

const base = { enabled: true, whatsappEnabled: false };
const first = {
  lastCustomerSeq: 0,
  state: "ai",
  assignedAdminId: null,
  locale: "zh-Hans",
};
const config = () =>
  parseSupportConfig({
    ...base,
    autoReplyEnabled: true,
    autoReplyText: "收到咨询",
    autoReplyTextEn: "Received",
  });

it("keeps legacy configurations off and private configuration out of public defaults", () => {
  expect(parseSupportConfig(base).autoReplyEnabled).toBe(false);
  expect(supportFirstReply(parseSupportConfig(base), first)).toBeNull();
});
it("uses an explicit automated prefix and the conversation language", () => {
  expect(supportFirstReply(config(), first)).toBe("【自动回复】收到咨询");
  expect(supportFirstReply(config(), { ...first, locale: "en" })).toBe(
    "[Auto reply] Received",
  );
  expect(
    supportFirstReply(
      { ...config(), autoReplyTextEn: "" },
      { ...first, locale: "en" },
    ),
  ).toBe("[Auto reply] 收到咨询");
});
it.each([
  { lastCustomerSeq: 1 },
  { state: "human" },
  { state: "closed" },
  { assignedAdminId: "assigned-fixture" },
])("does not greet existing or human-owned conversations: %o", (change) => {
  expect(supportFirstReply(config(), { ...first, ...change })).toBeNull();
});
it("supports the waiting queue without consuming AI consent or enabling support", () => {
  expect(supportFirstReply(config(), { ...first, state: "waiting" })).toBe(
    "【自动回复】收到咨询",
  );
  expect(supportFirstReply({ ...config(), enabled: false }, first)).toBeNull();
});
it.each([
  { autoReplyEnabled: true },
  { autoReplyEnabled: "true" },
  { autoReplyText: 123 },
  { autoReplyTextEn: "x".repeat(1001) },
  { autoReplyText: "invalid\0text" },
  { autoReplyEnabled: true, autoReplyText: "  " },
])("rejects malformed or empty enabled configuration: %o", (change) => {
  expect(() => parseSupportConfig({ ...base, ...change })).toThrow();
});

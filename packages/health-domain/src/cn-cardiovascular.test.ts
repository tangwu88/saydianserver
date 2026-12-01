import { describe, it, expect, vi, afterEach } from "vitest";
import type { Prisma } from "@prisma/client";
import {
  cnCardiovascularPolicy,
  requireCnCardiovascular,
  requireCnCardiovascularConsent,
  cnCardiovascularFactsAllowed,
  CN_CARDIO_NOTICE,
} from "./cn-cardiovascular";

afterEach(() => vi.unstubAllEnvs());
function db(
  flags: Record<string, unknown> = {
    cardiovascularEnabled: true,
    cardiovascularAiEnabled: true,
    hideAi: false,
  },
  metrics: unknown = undefined,
) {
  return {
    appSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => ({
        value: {
          enabled: [
            "member_health_screen",
            "member_cardiovascular_reports",
          ].includes(where.key),
        },
      }),
      findFirst: async ({ where }: { where: { key: string } }) => ({
        value: where.key === "cn_app_display" ? flags : metrics,
      }),
    },
    globalLegalDocument: {
      findFirst: vi.fn(async () => ({
        version: "cn-reviewed",
        contentHtml: "CN notice",
      })),
    },
    consentRecord: { findUnique: vi.fn(async () => null) },
  };
}
describe("CN cardiovascular product policy", () => {
  it("closes unknown product settings without changing the shared report switch", async () => {
    const h = db({});
    expect(await cnCardiovascularPolicy(h as never)).toEqual({
      enabled: false,
      aiEnabled: false,
    });
    await expect(requireCnCardiovascular(h as never)).rejects.toThrow(
      "暂未开放",
    );
  });
  it("retains deterministic assessment when this app hides AI", async () => {
    const h = db({ cardiovascularEnabled: true, cardiovascularAiEnabled: false, hideAi: true });
    expect(await requireCnCardiovascular(h as never)).toEqual({
      enabled: true,
      aiEnabled: false,
    });
    await expect(requireCnCardiovascular(h as never, true)).rejects.toThrow(
      "AI",
    );
  });
  it.each([true, false])("allows independent cardio AI while generic hideAi is %s", async hideAi => {
    expect(await requireCnCardiovascular(db({ cardiovascularEnabled: true, cardiovascularAiEnabled: true, hideAi }) as never, true)).toEqual({ enabled: true, aiEnabled: true });
  });
  it.each([undefined, null, "true", false])("never inherits generic AI for an absent or invalid independent flag %s", async cardiovascularAiEnabled => {
    const h = db({ cardiovascularEnabled: true, cardiovascularAiEnabled, hideAi: false });
    expect((await cnCardiovascularPolicy(h as never)).aiEnabled).toBe(false);
  });
  it("never enables the app feature at the US site", async () => {
    vi.stubEnv("DEPLOYMENT_SITE", "us");
    expect((await cnCardiovascularPolicy(db() as never)).enabled).toBe(false);
  });
  it("does not inherit generic health or another app's consent", async () => {
    const h = db();
    await expect(
      requireCnCardiovascularConsent(h as never, "synthetic-user"),
    ).rejects.toThrow("阅读并同意");
    expect(h.globalLegalDocument.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          documentType: CN_CARDIO_NOTICE,
          locale: "zh-Hans",
          reviewed: true,
          active: true,
        }),
      }),
    );
    expect(h.consentRecord.findUnique).toHaveBeenCalledWith({
      where: {
        userId_documentType_version: {
          userId: "synthetic-user",
          documentType: CN_CARDIO_NOTICE,
          version: "cn-reviewed",
        },
      },
    });
  });
  it("rejects a cached report as soon as its metric is closed", async () => {
    const h = db();
    const tx = h as unknown as Prisma.TransactionClient;
    expect(
      await cnCardiovascularFactsAllowed(tx, {
        series: [{ metric: "HEART_RATE" }],
      }),
    ).toBe(false);
    expect(
      await cnCardiovascularFactsAllowed(tx, {
        series: [{ metric: "BLOOD_PRESSURE" }, { metric: "SLEEP" }],
      }),
    ).toBe(true);
  });
});

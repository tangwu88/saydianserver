import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { recordSayRingRegistrationAnalysis } from "./say-ring-analysis-registration";

const member = "synthetic-member";

function harness() {
  const createConsent = vi.fn(async () => ({}));
  const createProfile = vi.fn(async () => ({}));
  const findMany = vi.fn(async ({ where }: { where: { documentType: string } }) => [
    {
      documentType: where.documentType,
      locale: "zh-Hans",
      version: `${where.documentType}-reviewed`,
      contentHtml: "<p>Reviewed test notice</p>",
    },
  ]);
  const tx = {
    globalLegalDocument: { findMany },
    consentRecord: { create: createConsent },
    healthProfile: { create: createProfile },
  } as unknown as Prisma.TransactionClient;
  return { tx, createConsent, createProfile, findMany };
}

describe("Say Ring registration analysis selections", () => {
  it("records no grant when the member selects nothing", async () => {
    const { tx, createConsent, createProfile, findMany } = harness();
    await recordSayRingRegistrationAnalysis(tx, member, "zh-Hans", undefined);
    await recordSayRingRegistrationAnalysis(tx, member, "zh-Hans", {});
    expect(findMany).not.toHaveBeenCalled();
    expect(createConsent).not.toHaveBeenCalled();
    expect(createProfile).not.toHaveBeenCalled();
  });

  it("records only the chosen notice and retains the shared health profile gate", async () => {
    const { tx, createConsent, createProfile } = harness();
    await recordSayRingRegistrationAnalysis(tx, member, "zh-Hans", {
      health: "health_ai_analysis-reviewed",
    });
    expect(createConsent).toHaveBeenCalledTimes(1);
    expect(createConsent).toHaveBeenCalledWith({
      data: {
        userId: member,
        documentType: "health_ai_analysis",
        version: "health_ai_analysis-reviewed",
        acceptedAt: expect.any(Date),
        source: "say_ring_registration",
      },
    });
    expect(createProfile).toHaveBeenCalledWith({
      data: {
        userId: member,
        analysisConsentVersion: "health_ai_analysis-reviewed",
        analysisConsentedAt: expect.any(Date),
      },
    });
  });

  it("rejects an outdated notice without writing a grant", async () => {
    const { tx, createConsent, createProfile } = harness();
    await expect(recordSayRingRegistrationAnalysis(tx, member, "zh-Hans", {
      health: "health_ai_analysis-reviewed",
      sleep: "expired",
    })).rejects.toMatchObject({ status: 409 });
    expect(createConsent).not.toHaveBeenCalled();
    expect(createProfile).not.toHaveBeenCalled();
  });
});

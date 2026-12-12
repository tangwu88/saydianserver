import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HealthReportWorker, PermanentTaskError } from "./health-report-worker";
import { SLEEP_QWEN_NOTICE_VERSION } from "@saydian/app-contracts";

vi.mock("./integration-secrets", () => ({
  resolveWorkerSecrets: vi.fn(async () => ({
    apiKey: "synthetic-test-key",
    baseUrl: "https://ai.example.invalid",
    model: "synthetic",
  })),
  markWorkerIntegrationVerified: vi.fn(async () => undefined),
}));

beforeEach(() => vi.stubEnv("APP_REALM", "global"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function harness() {
  const state: any = {
    report: {
      id: "synthetic-report",
      userId: "synthetic-member",
      status: "QUEUED",
      fullContent: null,
      adminConsentBypass: false,
      metricSummary: [
        {
          metric: "heart_rate",
          measurements: [{ key: "bpm", unit: "bpm", average: 72 }],
        },
      ],
      evidenceIndex: {
        byMetric: [{ metric: "heart_rate", recordIds: ["synthetic-record"] }],
        memberContext: {
          demographics: { ageYears: 45, gender: "female" },
          activityGoals: { steps: 8_000 },
        },
        dataQuality: {
          validRecordCount: 3,
          distinctDays: 3,
          excludedRecordCount: 1,
        },
      },
      windowStart: new Date("2026-08-01T00:00:00Z"),
      windowEnd: new Date("2026-08-31T00:00:00Z"),
      distinctDays: 3,
      validRecordCount: 3,
    },
    user: { status: "ACTIVE", locale: "en" },
    sleepEnabled: true,
    aiContent: null,
    profile: {
      analysisConsentedAt: new Date("2026-08-01T00:00:00Z"),
      analysisConsentWithdrawn: null,
      analysisConsentVersion: "reviewed-v1",
    },
    healthConsent: null,
    sleepConsent: {
      acceptedAt: new Date("2026-08-01T00:00:00Z"),
      withdrawnAt: null,
      version: "reviewed-v1",
    },
    documents: [
      {
        locale: "en",
        version: "reviewed-v1",
        contentHtml: "Synthetic reviewed notice",
      },
    ],
    consumed: { membershipId: null },
    restored: null,
    membership: null,
  };
  const prisma: any = {
    user: { findUnique: vi.fn(async () => state.user) },
    healthProfile: { findUnique: vi.fn(async () => state.profile) },
    consentRecord: {
      findFirst: vi.fn(async () => state.sleepConsent),
      findUnique: vi.fn(async () => state.healthConsent),
    },
    globalLegalDocument: { findMany: vi.fn(async () => state.documents) },
    healthReport: {
      findUnique: vi.fn(async () =>
        state.report ? { ...state.report } : null,
      ),
      update: vi.fn(async ({ data }: any) => Object.assign(state.report, data)),
      updateMany: vi.fn(async ({ where, data }: any) => {
        if (
          where.adminConsentBypass !== undefined &&
          where.adminConsentBypass !== state.report.adminConsentBypass
        )
          return { count: 0 };
        if (!where.status.in.includes(state.report.status)) return { count: 0 };
        Object.assign(state.report, data);
        return { count: 1 };
      }),
    },
    integrationConfig: {
      findUnique: vi.fn(async () => ({
        state: "CONFIGURED",
        publicConfig: { provider: "synthetic" },
      })),
    },
    appSetting: {
      findFirst: vi.fn(async () => ({
        value: { sleepAiEnabled: state.sleepEnabled },
      })),
    },
    notification: {
      upsert: vi.fn(async () => ({ id: "synthetic-notification" })),
    },
    outboxEvent: { upsert: vi.fn(async () => ({})) },
    reportCreditLedger: {
      findUnique: vi.fn(async ({ where }: any) =>
        where.idempotencyKey.startsWith("report-restore:")
          ? state.restored
          : state.consumed,
      ),
      aggregate: vi.fn(async () => ({ _sum: { delta: 0 } })),
      create: vi.fn(async ({ data }: any) => {
        state.restored = data;
        return data;
      }),
    },
    healthMembership: {
      findUnique: vi.fn(async () => state.membership),
      update: vi.fn(async () => ({})),
    },
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 1),
  };
  prisma.$transaction = vi.fn(async (run: any) => run(prisma));
  const beforeResponse = vi.fn<() => void>(() => undefined);
  const fetch = vi.fn(async () => {
    beforeResponse();
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify(
                state.aiContent ?? {
                  overview: "仅基于已获取的记录。",
                  trends: [
                    { metric: "heart_rate", text: "继续观察个人趋势。" },
                  ],
                  suggestions: ["保持规律作息。"],
                  limitations: ["不用于诊断或治疗。"],
                },
              ),
            },
          },
        ],
      }),
    };
  });
  vi.stubGlobal("fetch", fetch);
  return {
    state,
    prisma,
    fetch,
    beforeResponse,
    worker: new HealthReportWorker(prisma),
  };
}

describe("global health report execution consent", () => {
  function sleepHarness() {
    const h = harness();
    h.prisma.integrationConfig.findUnique.mockResolvedValue({
      state: "CONFIGURED",
      publicConfig: {
        provider: "synthetic",
        baseUrl: "https://open.bigmodel.cn/api/paas/v4",
      },
    });
    h.state.report.templateVersion = "sleep-report-v1";
    h.state.report.metricSummary = [
      {
        metric: "sleep",
        unit: "seconds",
        sdkDate: "2026-08-04",
        timezone: "+08:00",
        totalSeconds: 25200,
        deepSeconds: 7200,
        lightSeconds: 14400,
        remSeconds: 3600,
        awakeSeconds: 1200,
        sessions: [],
      },
    ];
    h.state.report.evidenceIndex = {
      byMetric: [{ metric: "sleep", recordIds: ["synthetic-private-source"] }],
      dataQuality: { distinctDays: 1 },
    };
    h.state.aiContent = {
      overview: "本次合成睡眠说明。",
      trends: [{ metric: "sleep", text: "仅分析已提供的阶段。" }],
      suggestions: ["保持规律作息。"],
      limitations: ["仅单日记录。"],
      sleepScore: {
        value: 78,
        scale: 100,
        confidence: "low",
        explanation: "仅为合成测试参考分。",
      },
    };
    return h;
  }

  it("sleep worker uses aggregate seconds, a separate AI score and no hardware/member identities", async () => {
    const h = sleepHarness();
    await h.worker.generate(h.state.report.id);
    const request = (
      h.fetch.mock.calls as unknown as Array<[unknown, { body: string }]>
    )[0]![1];
    const prompt = JSON.parse(request.body).messages;
    expect(prompt[0].content).toContain("sleepScore");
    expect(prompt[0].content).toContain("所有时长单位为秒");
    expect(prompt[1].content).toContain('"totalSeconds":25200');
    expect(prompt[1].content).not.toContain("synthetic-private-source");
    expect(prompt[1].content).not.toContain("synthetic-member");
    expect(h.state.report.fullContent.sleepScore.value).toBe(78);
    expect(h.prisma.notification.upsert.mock.calls[0][0].create.title).toBe(
      "睡眠报告已生成",
    );
    expect(h.prisma.appSetting.findFirst).toHaveBeenCalledTimes(3);
    expect(h.prisma.healthProfile.findUnique).not.toHaveBeenCalled();
    expect(h.prisma.consentRecord.findFirst).toHaveBeenCalledTimes(3);
    expect(
      h.prisma.globalLegalDocument.findMany.mock.calls[0][0].where.documentType,
    ).toBe("say_ring_sleep_analysis");
  });

  function qwenSleepHarness() {
    const h = sleepHarness();
    h.prisma.integrationConfig.findUnique.mockResolvedValue({
      state: "CONFIGURED",
      publicConfig: {
        provider: "openai-compatible",
        baseUrl: "https://maas.qianwenaiapi.com/compatible-mode/v1",
        model: "qwen3.8-flash",
      },
    });
    h.state.documents[0].version = SLEEP_QWEN_NOTICE_VERSION;
    h.state.sleepConsent.version = SLEEP_QWEN_NOTICE_VERSION;
    return h;
  }

  it("uses the same current notice as the API when an old English translation remains active", async () => {
    const h = qwenSleepHarness();
    h.state.documents = [
      {
        locale: "zh-Hans",
        version: SLEEP_QWEN_NOTICE_VERSION,
        contentHtml: "Reviewed current Qwen notice",
      },
      {
        locale: "en",
        version: "reviewed-v1",
        contentHtml: "Older BigModel notice",
      },
    ];
    await h.worker.generate(h.state.report.id);
    expect(h.state.report.status).toBe("READY");
    expect(
      h.prisma.globalLegalDocument.findMany.mock.calls[0][0].where,
    ).not.toHaveProperty("locale");
  });

  it("does not adopt an old English agreement when the current sleep notice names Qwen", async () => {
    const h = qwenSleepHarness();
    h.state.documents = [
      {
        locale: "zh-Hans",
        version: SLEEP_QWEN_NOTICE_VERSION,
        contentHtml: "Reviewed current Qwen notice",
      },
      {
        locale: "en",
        version: "reviewed-v1",
        contentHtml: "Older BigModel notice",
      },
    ];
    h.state.sleepConsent.version = "reviewed-v1";
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.state.report.fullContent).toBeNull();
  });

  it("generates a Qwen sleep report only after matching the new notice and member agreement", async () => {
    const h = qwenSleepHarness();
    await h.worker.generate(h.state.report.id);
    const [url, init] = h.fetch.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    expect(url).toBe(
      "https://maas.qianwenaiapi.com/compatible-mode/v1/chat/completions",
    );
    expect(JSON.parse(init.body)).toMatchObject({
      model: "qwen3.8-flash",
      enable_thinking: false,
      max_tokens: 4096,
      response_format: { type: "json_object" },
    });
    expect(init.body).not.toContain("synthetic-member");
    expect(init.body).not.toContain("synthetic-private-source");
    expect(h.state.report).toMatchObject({
      status: "READY",
      fullContent: { sleepScore: { value: 78 } },
    });
  });
  it.each(["old agreement", "old published notice"])(
    "never sends sleep data to Qwen using %s",
    async (scenario) => {
      const h = qwenSleepHarness();
      h.state.sleepConsent.version = "reviewed-v1";
      if (scenario === "old published notice")
        h.state.documents[0].version = "reviewed-v1";
      await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
        PermanentTaskError,
      );
      expect(h.fetch).not.toHaveBeenCalled();
      expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
    },
  );
  it("does not publish a Qwen result when its notice is replaced during generation", async () => {
    const h = qwenSleepHarness();
    h.beforeResponse.mockImplementation(() => {
      h.state.documents[0].version = "reviewed-v1";
      h.state.sleepConsent.version = "reviewed-v1";
    });
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.state.report.fullContent).toBeNull();
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });

  it("disabled sleep AI does not send queued data even when overall AI remains configured", async () => {
    const h = sleepHarness();
    h.state.sleepEnabled = false;
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("sleep AI disabled during generation does not publish a stale result", async () => {
    const h = sleepHarness();
    h.beforeResponse.mockImplementation(() => {
      h.state.sleepEnabled = false;
    });
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.state.report.fullContent).toBeNull();
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });

  it("sleep analysis consent withdrawn during generation does not publish or charge", async () => {
    const h = sleepHarness();
    h.state.consumed = null;
    h.beforeResponse.mockImplementation(() => {
      h.state.sleepConsent.withdrawnAt = new Date();
    });
    const error = await h.worker
      .generate(h.state.report.id)
      .catch((error) => error);
    expect(error).toBeInstanceOf(PermanentTaskError);
    await h.worker.failPermanently(h.state.report.id, error);
    expect(h.prisma.reportCreditLedger.create).not.toHaveBeenCalled();
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });
  it.each([
    [
      "missing sleep consent",
      (s: any) => {
        s.sleepConsent = null;
      },
    ],
    [
      "withdrawn sleep consent",
      (s: any) => {
        s.sleepConsent.withdrawnAt = new Date();
      },
    ],
    [
      "old sleep notice",
      (s: any) => {
        s.sleepConsent.version = "old";
      },
    ],
    [
      "attempted admin bypass",
      (s: any) => {
        s.report.adminConsentBypass = true;
      },
    ],
  ])("a Health App grant cannot authorize %s", async (_name, change) => {
    const h = sleepHarness();
    change(h.state);
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.fetch).not.toHaveBeenCalled();
  });
  it("sleep authorization remains valid when unrelated Health App consent is withdrawn", async () => {
    const h = sleepHarness();
    h.state.profile = null;
    await h.worker.generate(h.state.report.id);
    expect(h.state.report.status).toBe("READY");
    expect(h.prisma.healthProfile.findUnique).not.toHaveBeenCalled();
  });
  it("withdrawal and regrant while AI is running cannot publish the old result", async () => {
    const h = sleepHarness();
    h.beforeResponse.mockImplementation(() => {
      h.state.sleepConsent.acceptedAt = new Date("2026-08-02T00:00:00Z");
    });
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });
  it("uses the language of the accepted notice at each worker check", async () => {
    const h = harness();
    h.state.healthConsent = { source: "app_health_report:zh-Hans", withdrawnAt: null };
    h.state.documents = [
      { locale: "en", version: "reviewed-v2", contentHtml: "New English notice" },
      { locale: "zh-Hans", version: "reviewed-v1", contentHtml: "Chinese notice" },
    ];
    await h.worker.generate(h.state.report.id);
    expect(h.fetch).toHaveBeenCalledOnce();
    expect(h.prisma.globalLegalDocument.findMany.mock.calls).toHaveLength(3);
    for (const [query] of h.prisma.globalLegalDocument.findMany.mock.calls) {
      expect(query.where.locale.in).toEqual(["zh-Hans"]);
    }
    expect(h.state.report.status).toBe("READY");
  });

  it("checks current reviewed consent before transmission and again under locks before publishing", async () => {
    const h = harness();
    await h.worker.generate(h.state.report.id);
    expect(h.fetch).toHaveBeenCalledOnce();
    const request = (
      h.fetch.mock.calls as unknown as Array<[unknown, { body: string }]>
    )[0]![1];
    const prompt = JSON.parse(request.body).messages[1].content;
    expect(prompt).toContain('"ageYears":45');
    expect(prompt).toContain('"average":72');
    expect(prompt).not.toContain("synthetic-record");
    expect(h.prisma.healthProfile.findUnique).toHaveBeenCalledTimes(3);
    expect(h.prisma.globalLegalDocument.findMany).toHaveBeenCalledWith({
      where: {
        documentType: "health_ai_analysis",
        locale: { in: ["en"] },
        active: true,
        reviewed: true,
        publishedAt: { lte: expect.any(Date) },
      },
      orderBy: { publishedAt: "desc" },
      select: { version: true, locale: true, contentHtml: true },
    });
    expect(
      h.prisma.healthProfile.findUnique.mock.invocationCallOrder[0],
    ).toBeLessThan(h.fetch.mock.invocationCallOrder[0]!);
    expect(h.prisma.$queryRaw).toHaveBeenCalledTimes(3);
    expect(h.prisma.$queryRaw.mock.invocationCallOrder[2]).toBeLessThan(
      h.prisma.healthProfile.findUnique.mock.invocationCallOrder[2]!,
    );
    expect(h.state.report).toMatchObject({
      status: "READY",
      aiGenerated: true,
    });
    expect(h.prisma.notification.upsert).toHaveBeenCalledOnce();
    expect(h.prisma.outboxEvent.upsert).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "missing profile",
      (s: any) => {
        s.profile = null;
      },
    ],
    [
      "never consented",
      (s: any) => {
        s.profile.analysisConsentedAt = null;
      },
    ],
    [
      "withdrawn",
      (s: any) => {
        s.profile.analysisConsentWithdrawn = new Date();
      },
    ],
    [
      "outdated notice",
      (s: any) => {
        s.profile.analysisConsentVersion = "old";
      },
    ],
    [
      "no published notice",
      (s: any) => {
        s.documents = [];
      },
    ],
    [
      "empty notice",
      (s: any) => {
        s.documents[0].contentHtml = "  ";
      },
    ],
    [
      "disabled member",
      (s: any) => {
        s.user.status = "DISABLED";
      },
    ],
    [
      "pending deletion",
      (s: any) => {
        s.user.status = "DELETION_PENDING";
      },
    ],
    [
      "deleted member",
      (s: any) => {
        s.user.status = "DELETED";
      },
    ],
    [
      "missing member",
      (s: any) => {
        s.user = null;
      },
    ],
  ])("does not transmit data for %s", async (_name, change) => {
    const h = harness();
    change(h.state);
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.prisma.healthReport.update).not.toHaveBeenCalled();
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });

  it("honors a durable audited SUPER_ADMIN bypass without weakening member-status checks", async () => {
    const h = harness();
    h.state.report.adminConsentBypass = true;
    h.state.profile = null;
    h.state.documents = [];
    await h.worker.generate(h.state.report.id);
    expect(h.fetch).toHaveBeenCalledOnce();
    expect(h.state.report).toMatchObject({
      status: "READY",
      adminConsentBypass: true,
      aiGenerated: true,
    });
    expect(h.prisma.healthProfile.findUnique).not.toHaveBeenCalled();
    expect(h.prisma.globalLegalDocument.findMany).not.toHaveBeenCalled();

    const inactive = harness();
    inactive.state.report.adminConsentBypass = true;
    inactive.state.user.status = "DISABLED";
    await expect(
      inactive.worker.generate(inactive.state.report.id),
    ).rejects.toBeInstanceOf(PermanentTaskError);
    expect(inactive.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [
      "withdrawal",
      (s: any) => {
        s.profile.analysisConsentWithdrawn = new Date();
      },
    ],
    [
      "notice replacement",
      (s: any) => {
        s.documents[0].version = "reviewed-v2";
      },
    ],
    [
      "account disable",
      (s: any) => {
        s.user.status = "DISABLED";
      },
    ],
    [
      "withdrawal then regrant",
      (s: any) => {
        s.profile.analysisConsentedAt = new Date("2026-08-02T00:00:00Z");
      },
    ],
  ])(
    "discards AI results after %s and restores the credit once through permanent failure",
    async (_name, change) => {
      const h = harness();
      h.beforeResponse.mockImplementation(() => change(h.state));
      const error = await h.worker
        .generate(h.state.report.id)
        .catch((error) => error);
      expect(error).toBeInstanceOf(PermanentTaskError);
      expect(h.fetch).toHaveBeenCalledOnce();
      expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
      expect(h.prisma.outboxEvent.upsert).not.toHaveBeenCalled();
      expect(h.state.report.fullContent).toBeNull();
      // OutboxWorker invokes this on PermanentTaskError and records DEAD_LETTER.
      await h.worker.failPermanently(h.state.report.id, error);
      await h.worker.failPermanently(h.state.report.id, error);
      expect(h.state.report.status).toBe("FAILED");
      expect(h.prisma.reportCreditLedger.create).toHaveBeenCalledOnce();
      expect(h.state.restored).toMatchObject({
        delta: 1,
        idempotencyKey: "report-restore:synthetic-report",
      });
      await h.worker.generate(h.state.report.id);
      expect(h.fetch).toHaveBeenCalledOnce();
    },
  );

  it("does not overwrite a report revoked while AI is running", async () => {
    const h = harness();
    h.beforeResponse.mockImplementation(() => {
      h.state.report.status = "REVOKED";
    });
    await h.worker.generate(h.state.report.id);
    expect(h.state.report).toMatchObject({
      status: "REVOKED",
      fullContent: null,
    });
    expect(h.prisma.notification.upsert).not.toHaveBeenCalled();
  });

  it("does not send data when consent is withdrawn during the GENERATING transition", async () => {
    const h = harness();
    h.prisma.healthReport.updateMany.mockImplementation(async () => {
      h.state.profile.analysisConsentWithdrawn = new Date();
      return { count: 1 };
    });
    await expect(h.worker.generate(h.state.report.id)).rejects.toBeInstanceOf(
      PermanentTaskError,
    );
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("does not resurrect a report revoked before its GENERATING transition", async () => {
    const h = harness();
    h.prisma.healthReport.updateMany.mockImplementation(async () => {
      h.state.report.status = "REVOKED";
      return { count: 0 };
    });
    await h.worker.generate(h.state.report.id);
    expect(h.state.report.status).toBe("REVOKED");
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it.each(["FAILED", "REVOKED", "AWAITING_PAYMENT", "READY"])(
    "does not generate a stale %s task",
    async (status) => {
      const h = harness();
      h.state.report.status = status;
      await h.worker.generate(h.state.report.id);
      expect(h.fetch).not.toHaveBeenCalled();
      expect(h.prisma.healthReport.update).not.toHaveBeenCalled();
    },
  );

  it("uses the preferred-language latest notice before English fallback", async () => {
    const h = harness();
    h.state.user.locale = "zh_TW";
    h.state.profile.analysisConsentVersion = "traditional-v1";
    h.state.documents = [
      { locale: "en", version: "newer-english", contentHtml: "English notice" },
      { locale: "zh-Hant", version: "traditional-v1", contentHtml: "繁體聲明" },
    ];
    await h.worker.generate(h.state.report.id);
    expect(h.state.report.status).toBe("READY");
    expect(
      h.prisma.globalLegalDocument.findMany.mock.calls[0][0].where.locale.in,
    ).toEqual(["zh-Hant", "en"]);
  });

  it("falls back to reviewed English when the member's language is unavailable", async () => {
    const h = harness();
    h.state.user.locale = "de-DE";
    await h.worker.generate(h.state.report.id);
    expect(h.state.report.status).toBe("READY");
    expect(
      h.prisma.globalLegalDocument.findMany.mock.calls[0][0].where.locale.in,
    ).toEqual(["de", "en"]);
  });

  it("restores active membership credit once and never grants an unconsumed credit", async () => {
    const h = harness();
    h.state.consumed.membershipId = "synthetic-membership";
    h.state.membership = {
      id: "synthetic-membership",
      status: "ACTIVE",
      expiresAt: new Date(Date.now() + 86_400_000),
    };
    await h.worker.failPermanently(
      h.state.report.id,
      new PermanentTaskError("consent withdrawn"),
    );
    await h.worker.failPermanently(
      h.state.report.id,
      new PermanentTaskError("consent withdrawn"),
    );
    expect(h.prisma.healthMembership.update).toHaveBeenCalledOnce();
    expect(h.prisma.$executeRaw.mock.calls[0][1]).toBe(`health-report-create:${h.state.report.userId}`);
    expect(h.prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(h.prisma.healthMembership.update.mock.invocationCallOrder[0]);
    expect(h.state.restored.membershipId).toBe("synthetic-membership");
    const withoutCredit = harness();
    withoutCredit.state.consumed = null;
    await withoutCredit.worker.failPermanently(
      withoutCredit.state.report.id,
      new Error("consent withdrawn"),
    );
    expect(
      withoutCredit.prisma.reportCreditLedger.create,
    ).not.toHaveBeenCalled();
  });

  it("checks fresh report state under the failure lock before restoring credit", async () => {
    const h = harness();
    h.prisma.$queryRaw.mockImplementation(async () => {
      h.state.report.status = "READY";
      return [];
    });
    await h.worker.failPermanently(
      h.state.report.id,
      new Error("late failure"),
    );
    expect(h.prisma.reportCreditLedger.create).not.toHaveBeenCalled();
    expect(h.state.report.status).toBe("READY");
  });

  it("cannot bypass health consent through the retired domestic realm flag", async () => {
    vi.stubEnv("APP_REALM", "domestic");
    const h = harness();
    h.state.profile = null;
    h.state.documents = [];
    await expect(h.worker.generate(h.state.report.id)).rejects.toThrow(
      /consent is missing/,
    );
    expect(h.prisma.healthProfile.findUnique).toHaveBeenCalled();
    expect(h.prisma.globalLegalDocument.findMany).not.toHaveBeenCalled();
    expect(h.prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminHealthReportsService } from "./admin-health-reports.service";
import { AdminHealthReportsController } from "./admin-health-reports.controller";
import { HealthReportsService } from "../reports/health-reports.service";
import { SLEEP_REPORT_TEMPLATE } from "@saydian/app-contracts";

const memberId = "11111111-1111-4111-8111-111111111111";
const reportId = "22222222-2222-4222-8222-222222222222";
const current = { id: "synthetic-admin", role: "SUPER_ADMIN", roles: ["SUPER_ADMIN"] };
const auditor = { id: "synthetic-auditor", role: "HEALTH_AUDITOR", roles: ["HEALTH_AUDITOR"] };
const request = { memberId, idempotencyKey: "synthetic-request-0001" };

function harness(initialCredits = 1) {
  let state: any = { reports: [], keys: [], credits: initialCredits, ledgers: [], outbox: [], audits: [] };
  const withMember = (report: any) => report ? { ...report, user: { compatibilityId: 42, nickname: "Synthetic member" } } : report;
  const records = [1, 2, 3].map(day => ({ id: `synthetic-${day}`, metric: "HEART_RATE", observedAt: new Date(Date.now() - day * 86_400_000), timezoneOffsetMinutes: 0, values: { bpm: 65 + day }, quality: "VALID", sourceModel: "TEST", ecgArtifact: null }));
  const db: any = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    user: { findUnique: vi.fn().mockResolvedValue({ status: "ACTIVE", locale: "en" }) },
    healthProfile: { findUnique: vi.fn().mockResolvedValue({ analysisConsentedAt: new Date(), analysisConsentWithdrawn: null, analysisConsentVersion: "reviewed-test" }) },
    consentRecord: { findUnique: vi.fn().mockResolvedValue(null) },
    globalLegalDocument: { findMany: vi.fn().mockResolvedValue([{ version: "reviewed-test", locale: "en", contentHtml: "Synthetic reviewed notice" }]) },
    healthRecord: { findMany: vi.fn().mockResolvedValue(records) },
    healthMembership: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null), aggregate: vi.fn().mockResolvedValue({ _sum: { remainingCredits: 0 } }) },
    reportCreditLedger: {
      aggregate: vi.fn(async () => ({ _sum: { delta: state.credits } })),
      findUnique: vi.fn(async ({ where }: any) => state.ledgers.find((r: any) => r.idempotencyKey === where.idempotencyKey)),
      create: vi.fn(async ({ data }: any) => { state.ledgers.push(data); state.credits += data.delta; return data; }),
    },
    integrationConfig: { findUnique: vi.fn().mockResolvedValue({ state: "CONFIGURED", publicConfig: { provider: "synthetic-openai-compatible" } }) },
    integrationSecret: { findUnique: vi.fn().mockResolvedValue(null) },
    healthReport: {
      findFirst: vi.fn(async ({ where }: any) => [...state.reports].reverse().find((r: any) => (!where.userId || r.userId === where.userId) && (!where.id || r.id === where.id) && (!where.inputDigest || r.inputDigest === where.inputDigest) && (!where.templateVersion?.not || r.templateVersion !== where.templateVersion.not) && (!where.status || where.status.in.includes(r.status)))),
      findUnique: vi.fn(async ({ where }: any) => withMember(state.reports.find((r: any) => r.id === where.id))),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => withMember(state.reports.find((r: any) => r.id === where.id))),
      create: vi.fn(async ({ data }: any) => { const now = new Date(); const r = { ...data, id: reportId, status: "AWAITING_PAYMENT", createdAt: now, updatedAt: now, generatedAt: null, aiGenerated: false }; state.reports.push(r); return r; }),
      update: vi.fn(async ({ where, data }: any) => Object.assign(state.reports.find((r: any) => r.id === where.id), data)),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const report = state.reports.find((row: any) => row.id === where.id && row.status === where.status && row.updatedAt.getTime() === where.updatedAt.getTime());
        if (!report) return { count: 0 };
        Object.assign(report, data, { updatedAt: new Date(report.updatedAt.getTime() + 1_000) });
        return { count: 1 };
      }),
    },
    idempotencyRecord: {
      findUnique: vi.fn(async ({ where }: any) => state.keys.find((r: any) => r.userId === where.userId_scope_key.userId && r.scope === where.userId_scope_key.scope && r.key === where.userId_scope_key.key)),
      create: vi.fn(async ({ data }: any) => { state.keys.push(data); return data; }),
    },
    outboxEvent: { upsert: vi.fn(async ({ create }: any) => { state.outbox.push(create); return create; }) },
    auditLog: { create: vi.fn(async ({ data }: any) => { state.audits.push(data); return data; }) },
  };
  // Serial synthetic transactions model the member lock and rollback; the SQL
  // assertion below ensures production uses a database, not process-local lock.
  let tail = Promise.resolve();
  db.$transaction = vi.fn((run: any) => {
    const result = tail.then(async () => { const before = structuredClone(state); try { return await run(db); } catch (error) { state = before; throw error; } });
    tail = result.then(() => undefined, () => undefined); return result;
  });
  const secrets = { resolve: vi.fn().mockResolvedValue({ apiKey: "SYNTHETIC-NOT-A-KEY", baseUrl: "https://provider.invalid" }) };
  const reports = new HealthReportsService(db);
  return { db, secrets, reports, service: new AdminHealthReportsService(db, reports, secrets as any), get state() { return state; } };
}

beforeEach(() => {
  for (const [name, value] of Object.entries({ APP_REALM: "global", WORKER_OUTBOUND_PAUSED: "false", BUSINESS_WRITES_PAUSED: "false", MAINTENANCE_READ_ONLY: "false", H5_DEMO_ENABLED: "false", AI_PROVIDER: "disabled" })) vi.stubEnv(name, value);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Third-party calls are forbidden in these tests"); }));
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("international admin health-report availability", () => {
  it("carries the stored App distance unit into the queued AI snapshot without rewriting raw records", async () => {
    const h = harness(0);
    const records = [1, 2, 3].map(day => ({
      id: `synthetic-distance-${day}`, metric: "DISTANCE",
      observedAt: new Date(Date.now() - day * 86_400_000), timezoneOffsetMinutes: 0,
      values: { value: 1.5 }, unit: "km", quality: "VALID", ecgArtifact: null,
    }));
    h.db.healthRecord.findMany.mockResolvedValue(records);
    await h.service.create(request, current);
    expect(h.state.reports[0].metricSummary).toEqual([
      expect.objectContaining({ metric: "distance", average: 1_500,
        measurements: [expect.objectContaining({ unit: "m", average: 1_500 })],
      }),
    ]);
    expect(records.map(record => ({ values: record.values, unit: record.unit }))).toEqual([
      { values: { value: 1.5 }, unit: "km" },
      { values: { value: 1.5 }, unit: "km" },
      { values: { value: 1.5 }, unit: "km" },
    ]);
    expect(h.state.outbox).toHaveLength(1);
    expect(h.state.credits).toBe(0);
  });

  it.each(["QUEUED", "GENERATING", "FAILED"])("keeps a newer %s sleep report out of the wellness generation panel", async status => {
    const h = harness();
    const previousWellnessId = "33333333-3333-4333-8333-333333333333";
    h.state.reports.push(
      { id: previousWellnessId, userId: memberId, templateVersion: "wellness-report-v1", status: "READY", createdAt: new Date(Date.now() - 86_400_000) },
      { id: reportId, userId: memberId, templateVersion: SLEEP_REPORT_TEMPLATE, status, failureReason: "睡眠 AI 服务尚未完成配置", createdAt: new Date() },
    );
    const result = await h.service.availability(memberId, current);
    expect(result).toMatchObject({ canGenerate: true, reasons: [], latestReport: { id: previousWellnessId, status: "ready" } });
    expect(JSON.stringify(result)).not.toContain("睡眠 AI 服务尚未完成配置");
    expect(h.state.reports).toHaveLength(2);
  });
  it("does not adopt a sleep-only report as the latest wellness report", async () => {
    const h = harness();
    h.state.reports.push({ id: reportId, userId: memberId, templateVersion: SLEEP_REPORT_TEMPLATE, status: "GENERATING", createdAt: new Date() });
    expect(await h.service.availability(memberId, current)).toMatchObject({ canGenerate: true, latestReport: null });
  });
  it("returns public Chinese readiness without credentials or health record values", async () => {
    const h = harness(); const result = await h.service.availability(memberId, current);
    expect(result).toMatchObject({ canGenerate: true, reasons: [], validRecordCount: 3, distinctDays: 3, minimumDistinctDays: 3, consentRequired: false, memberConsentBypass: true, reportCreditBypass: true, availableCredits: 1, latestReport: null });
    expect(JSON.stringify(result)).not.toMatch(/SYNTHETIC-NOT-A-KEY|provider.invalid|bpm|recordIds/);
  });
  it.each(["WORKER_OUTBOUND_PAUSED", "BUSINESS_WRITES_PAUSED", "MAINTENANCE_READ_ONLY"])("blocks %s without creating or consuming", async flag => {
    vi.stubEnv(flag, "true"); const h = harness();
    expect((await h.service.availability(memberId, current)).reasons).toContainEqual(expect.objectContaining({ code: "worker_paused" }));
    await expect(h.service.create(request, current)).rejects.toMatchObject({ response: expect.objectContaining({ errorKey: "health_report_unavailable" }), status: 409 });
    expect(h.state).toMatchObject({ reports: [], outbox: [], credits: 1 });
  });
  it.each(["member", "data", "provider", "credentials", "demo"])("fails closed for %s", async scenario => {
    const h = harness();
    if (scenario === "member") h.db.user.findUnique.mockResolvedValue({ status: "FROZEN", locale: "en" });
    if (scenario === "data") h.db.healthRecord.findMany.mockResolvedValue([]);
    if (scenario === "provider") h.db.integrationConfig.findUnique.mockResolvedValue({ state: "UNCONFIGURED" });
    if (scenario === "credentials") h.secrets.resolve.mockRejectedValue(new Error("secret read failed"));
    if (scenario === "demo") vi.stubEnv("H5_DEMO_ENABLED", "true");
    expect((await h.service.availability(memberId, current)).canGenerate).toBe(false);
    await expect(h.service.create(request, current)).rejects.toMatchObject({ status: 409 });
    expect(h.state).toMatchObject({ reports: [], outbox: [], ledgers: [] });
  });
  it("lets SUPER_ADMIN generate without member report credits while auditors still require one", async () => {
    const admin = harness(0);
    expect(await admin.service.availability(memberId, current)).toMatchObject({ canGenerate: true, reportCreditBypass: true, availableCredits: 0 });
    await expect(admin.service.create(request, current)).resolves.toMatchObject({ report: { status: "queued", needsPayment: false } });
    expect(admin.state).toMatchObject({ credits: 0, ledgers: [] });
    expect(admin.state.audits).toContainEqual(expect.objectContaining({ afterJson: expect.objectContaining({ reportCreditBypassed: true }) }));

    const reviewer = harness(0);
    expect(await reviewer.service.availability(memberId, auditor)).toMatchObject({ canGenerate: false, reportCreditBypass: false, reasons: [expect.objectContaining({ code: "credits_required" })] });
    await expect(reviewer.service.create(request, auditor)).rejects.toMatchObject({ status: 409 });
  });
  it.each(["missing", "withdrawn", "outdated", "notice"])("lets only SUPER_ADMIN bypass %s member consent while preserving an audited decision", async scenario => {
    const h = harness();
    if (scenario === "missing") h.db.healthProfile.findUnique.mockResolvedValue(null);
    if (scenario === "withdrawn") h.db.healthProfile.findUnique.mockResolvedValue({ analysisConsentedAt: new Date(), analysisConsentWithdrawn: new Date(), analysisConsentVersion: "reviewed-test" });
    if (scenario === "outdated") h.db.globalLegalDocument.findMany.mockResolvedValue([{ version: "new-version", locale: "en", contentHtml: "Test" }]);
    if (scenario === "notice") h.db.globalLegalDocument.findMany.mockResolvedValue([]);
    const availability = await h.service.availability(memberId, current);
    expect(availability).toMatchObject({ canGenerate: true, consentRequired: false, memberConsentBypass: true });
    expect(availability.reasons).not.toContainEqual(expect.objectContaining({ code: "consent_required" }));
    await expect(h.service.create(request, current)).resolves.toMatchObject({ reused: false, report: { id: reportId } });
    expect(h.state.audits).toContainEqual(expect.objectContaining({
      action: "HEALTH_REPORT_GENERATE_REQUEST",
      afterJson: expect.objectContaining({ memberId, memberConsentBypassed: true }),
    }));
  });
  it("keeps member consent mandatory for HEALTH_AUDITOR", async () => {
    const h = harness(); h.db.healthProfile.findUnique.mockResolvedValue(null);
    expect(await h.service.availability(memberId, auditor)).toMatchObject({
      canGenerate: false,
      consentRequired: true,
      memberConsentBypass: false,
      reasons: [expect.objectContaining({ code: "consent_required" })],
    });
    await expect(h.service.create(request, auditor)).rejects.toMatchObject({ status: 409 });
    expect(h.state).toMatchObject({ reports: [], outbox: [], ledgers: [] });
  });
  it("enforces current roles, global scope and valid member IDs before data access", async () => {
    const h = harness();
    await expect(h.service.availability(memberId, { ...current, roles: ["READ_ONLY"] })).rejects.toMatchObject({ status: 403 });
    await expect(h.service.availability("not-a-uuid", current)).rejects.toMatchObject({ status: 400 });
    expect(h.db.user.findUnique).not.toHaveBeenCalled();
    h.db.user.findUnique.mockResolvedValue(null);
    await expect(h.service.availability(memberId, current)).rejects.toMatchObject({ status: 404 });
    vi.stubEnv("APP_REALM", "domestic");
    await expect(h.service.availability(memberId, current)).rejects.toMatchObject({ status: 404 });
  });
  it.each(["http://provider.invalid", "https://user:password@provider.invalid", "not-a-url"])("rejects an unsafe AI endpoint without external probes: %s", async baseUrl => {
    const h = harness(); h.secrets.resolve.mockResolvedValue({ apiKey: "SYNTHETIC", baseUrl });
    expect((await h.service.availability(memberId, current)).reasons).toContainEqual(expect.objectContaining({ code: "ai_credentials_unavailable" }));
    await expect(h.service.create(request, current)).rejects.toMatchObject({ status: 409 });
    expect(h.state.reports).toHaveLength(0);
  });
});

describe("atomic report creation and admin read", () => {
  it("serializes concurrent admin-key and consumer reuse without charging an admin-generated report", async () => {
    const h = harness();
    const first = await h.service.create(request, current);
    const result = await Promise.all([h.service.create({ ...request, idempotencyKey: "different-admin-key" }, current), h.reports.create(memberId)]);
    expect(first).toMatchObject({ report: { id: reportId, status: "queued", needsPayment: false } });
    expect(result[0]).toMatchObject({ report: { id: reportId, status: "queued", needsPayment: false } });
    expect(result[1]).toMatchObject({ id: reportId, status: "queued", needsPayment: false });
    expect(result[1]).not.toHaveProperty("reused");
    expect(h.state).toMatchObject({ credits: 1 });
    expect(h.state.reports).toHaveLength(1); expect(h.state.ledgers).toHaveLength(0); expect(h.state.outbox).toHaveLength(1);
    expect(h.db.$executeRaw.mock.calls[0]![0].join("")).toContain("pg_advisory_xact_lock");
    expect(h.db.$executeRaw.mock.calls[0]![1]).toBe(`health-report-create:${memberId}`);
    expect(h.db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(h.db.healthReport.create.mock.invocationCallOrder[0]);
  });
  it("returns the same keyed report without a second credit and keeps auditor consent checks on replay", async () => {
    const h = harness(); expect(await h.service.create(request, current)).toMatchObject({ reused: false });
    expect(await h.service.create(request, current)).toMatchObject({ reused: true, report: { id: reportId } });
    h.db.healthProfile.findUnique.mockResolvedValue({ analysisConsentedAt: new Date(), analysisConsentWithdrawn: new Date(), analysisConsentVersion: "reviewed-test" });
    await expect(h.service.create(request, auditor)).rejects.toMatchObject({ status: 409 });
    expect(h.state.ledgers).toHaveLength(0);
  });
  it("resolves credentials before taking a transaction connection, without nested secret pool queries", async () => {
    const h = harness(); await h.service.create(request, current);
    expect(h.secrets.resolve).toHaveBeenCalledOnce();
    expect(h.secrets.resolve.mock.invocationCallOrder[0]).toBeLessThan(h.db.$executeRaw.mock.invocationCallOrder[0]);
  });
  it("refuses a credentials snapshot if its configuration changed before the transaction", async () => {
    const h = harness();
    h.db.integrationSecret.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ updatedAt: new Date() });
    await expect(h.service.create(request, current)).rejects.toThrow("配置已变更");
    expect(h.state).toMatchObject({ reports: [], credits: 1, outbox: [], ledgers: [] });
  });
  it("rolls back report, credit and outbox when audit persistence fails", async () => {
    const h = harness(); h.db.auditLog.create.mockRejectedValue(new Error("audit unavailable"));
    await expect(h.service.create(request, current)).rejects.toThrow("audit unavailable");
    expect(h.state).toMatchObject({ reports: [], keys: [], credits: 1, ledgers: [], outbox: [] });
  });
  it("preserves the consumer awaiting-payment shape without credits and does not expose admin bypass inputs", async () => {
    const h = harness(0); expect(await h.reports.create(memberId)).toMatchObject({ status: "awaiting_payment", needsPayment: true });
    expect(h.state.outbox).toHaveLength(0);
    await expect(h.service.create({ ...request, granted: true }, current)).rejects.toMatchObject({ status: 400 });
    await expect(h.service.create({ ...request, idempotencyKey: "short" }, current)).rejects.toMatchObject({ status: 400 });
  });
  it("queues an existing unpaid report for SUPER_ADMIN without consuming a later credit", async () => {
    const h = harness(0); await h.reports.create(memberId); h.state.credits = 1;
    expect(await h.service.create(request, current)).toMatchObject({ reused: true, report: { status: "queued", needsPayment: false } });
    expect(h.state.credits).toBe(1); expect(h.state.ledgers).toHaveLength(0); expect(h.state.reports).toHaveLength(1);
  });
  it("returns audited ready content, never raw evidence or internal failure details", async () => {
    const h = harness(); await h.service.create(request, current);
    Object.assign(h.state.reports[0], { status: "READY", fullContent: { overview: "Synthetic reference only" }, aiGenerated: true });
    expect(await h.service.detail(reportId, current, "test-read")).toMatchObject({ id: reportId, memberId, member: { memberNo: "42", nickname: "Synthetic member" }, status: "ready", content: { overview: "Synthetic reference only" }, updatedAt: expect.any(String) });
    expect(await h.service.detail(reportId, current)).not.toHaveProperty("evidence");
    h.db.auditLog.create.mockRejectedValue(new Error("audit unavailable"));
    await expect(h.service.detail(reportId, current)).rejects.toThrow("audit unavailable");
  });
  it("lets only SUPER_ADMIN revise narrative content while preserving evidence and recording hashes", async () => {
    const h = harness(); await h.service.create(request, current);
    const existing = {
      overview: "Synthetic daily health overview",
      trends: [{ metric: "HEART_RATE", text: "Original trend", evidenceRecordIds: ["synthetic-1", "synthetic-2"] }],
      suggestions: ["Keep a regular routine"],
      limitations: ["Only three days are available"],
    };
    Object.assign(h.state.reports[0], { status: "READY", fullContent: existing, aiGenerated: true });
    const expectedUpdatedAt = h.state.reports[0].updatedAt.toISOString();
    const result = await h.service.update(reportId, {
      expectedUpdatedAt,
      content: {
        overview: "Updated daily health overview",
        trends: [{ metric: "HEART_RATE", text: "Updated trend explanation" }],
        suggestions: ["Keep a regular routine", "Review longer-term changes"],
        limitations: ["Only three days are available"],
      },
    }, current, "test-update");
    expect(result).toMatchObject({
      id: reportId,
      member: { memberNo: "42", nickname: "Synthetic member" },
      content: {
        overview: "Updated daily health overview",
        trends: [{ metric: "HEART_RATE", text: "Updated trend explanation", evidenceRecordIds: ["synthetic-1", "synthetic-2"] }],
        safetyNotice: expect.stringContaining("不用于诊断或治疗"),
      },
    });
    expect(h.state.audits).toContainEqual(expect.objectContaining({
      action: "HEALTH_REPORT_UPDATE",
      requestId: "test-update",
      beforeJson: expect.objectContaining({ contentHash: expect.stringMatching(/^[a-f0-9]{64}$/) }),
      afterJson: expect.objectContaining({ contentHash: expect.stringMatching(/^[a-f0-9]{64}$/), changedSections: expect.arrayContaining(["overview", "trends", "suggestions"]) }),
    }));
    await expect(h.service.update(reportId, { expectedUpdatedAt: result.updatedAt, content: result.content }, auditor)).rejects.toMatchObject({ status: 403 });
  });
  it("rejects stale edits and any attempt to change or reorder measured metrics", async () => {
    const h = harness(); await h.service.create(request, current);
    Object.assign(h.state.reports[0], {
      status: "READY",
      fullContent: {
        overview: "Synthetic overview",
        trends: [{ metric: "HEART_RATE", text: "Original trend", evidenceRecordIds: ["synthetic-1"] }],
        suggestions: [],
        limitations: ["Synthetic limitation"],
      },
    });
    const content = { overview: "Synthetic overview", trends: [{ metric: "TEMPERATURE", text: "Changed" }], suggestions: [], limitations: ["Synthetic limitation"] };
    await expect(h.service.update(reportId, { expectedUpdatedAt: new Date(0).toISOString(), content }, current)).rejects.toMatchObject({ status: 409 });
    await expect(h.service.update(reportId, { expectedUpdatedAt: h.state.reports[0].updatedAt.toISOString(), content }, current)).rejects.toMatchObject({ status: 400 });
    expect(h.db.healthReport.updateMany).not.toHaveBeenCalled();
  });
  it("keeps report content absent for revoked/failed states and checks authorization", async () => {
    const h = harness(); await h.service.create(request, current);
    Object.assign(h.state.reports[0], { status: "REVOKED", fullContent: { sensitive: true } });
    expect(await h.service.detail(reportId, current)).not.toHaveProperty("content");
    await expect(h.service.detail(reportId, { ...current, roles: ["CUSTOMER_SERVICE"] })).rejects.toMatchObject({ status: 403 });
    expect(Reflect.getMetadata("saydian.admin-roles", AdminHealthReportsController)).toEqual(["SUPER_ADMIN", "HEALTH_AUDITOR"]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentService } from "./content.service";
import {
  parseEcgInput,
  parseEcgReply,
  ECG_AI_LIMITATION,
} from "./ecg-interpretation";

const answer = {
  summary: "摘要保留了部分采样点，不能替代完整记录。",
  signalNotes: ["采样点之间有间隔，细节可能丢失。"],
  measurementNotes: ["设备指标用于查看本次采集背景。"],
  suggestions: ["保持静止并按设备提示接触电极。"],
};
const input = {
  consent: true,
  noticeVersion: "synthetic",
  sampleFrequency: 250,
  sampleCount: 1500,
  points: Array.from({ length: 128 }, (_, i) => [i * 11, i % 2 ? 0.4 : -0.2]),
  metrics: { heartRate: 70 },
};
function fixture() {
  vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
  const integration = {
    state: "CONFIGURED",
    publicConfig: {
      provider: "qwen",
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      model: "qwen-plus",
    },
  };
  const db: any = {
    integrationConfig: { findUnique: vi.fn(async () => integration) },
    consentRecord: { create: vi.fn(async () => ({})) },
  };
  const secrets: any = {
    resolve: vi.fn(async () => ({ apiKey: "SECRET_SENTINEL" })),
  };
  const service = new ContentService(db, secrets),
    gate = vi.fn(async () => undefined);
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(answer) } }],
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  return { db, integration, service, gate, fetcher };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe("CN ECG explicit, bounded interpretation", () => {
  it("accepts scoped non-diagnostic limitations and a whole JSON code fence", () => {
    const limited = { ...answer, summary: "摘要不能替代医疗诊断，也不能评估疾病风险。" };
    expect(parseEcgReply(JSON.stringify(limited))).toEqual(limited);
    expect(parseEcgReply("```json\n" + JSON.stringify(limited) + "\n```")).toEqual(limited);
  });
  it("disclaimers never exempt an unsupported positive claim or embedded object", () => {
    for (const summary of ["不是医疗诊断，心肌炎风险低", "不能评估风险，波形正常", "不能替代医疗诊断，风险为20%"])
      expect(() => parseEcgReply(JSON.stringify({ ...answer, summary }))).toThrow();
    expect(() => parseEcgReply("说明：" + JSON.stringify(answer))).toThrow();
  });
  it("announces remembered scope only in a new provider-bound version", async () => {
    const h = fixture(), notice = await h.service.ecgInterpretationNotice();
    expect(notice.rememberConsentSupported).toBe(true);
    expect(notice.noticeVersion).toMatch(/^cn-ecg-waveform-20261211-v2-/);
    expect(notice.disclosure).toContain("撤回授权");
    expect(notice.disclosure).toContain("加密保存在手机");
    await expect(h.service.interpretEcg("user", { ...input, noticeVersion: notice.noticeVersion.replace("-v2-", "-v1-") }, h.gate)).rejects.toThrow();
    expect(h.fetcher).not.toHaveBeenCalled();
  });
  it("sends only numeric preview after versioned consent and keeps audit only", async () => {
    const h = fixture(),
      notice = await h.service.ecgInterpretationNotice();
    const result = await h.service.interpretEcg(
      "private-user",
      { ...input, noticeVersion: notice.noticeVersion },
      h.gate,
    );
    expect(result).toMatchObject({
      ...answer,
      limitation: ECG_AI_LIMITATION,
      provider: "阿里云千问",
    });
    expect(h.gate).toHaveBeenCalledTimes(3);
    const wire = JSON.parse((h.fetcher.mock.calls as any)[0][1].body);
    expect(wire.messages[1].content).not.toMatch(
      /private-user|SECRET|noticeVersion|consent|device|measuredAt/,
    );
    expect(JSON.parse(wire.messages[1].content).points).toHaveLength(128);
    expect(h.db.consentRecord.create).toHaveBeenCalledOnce();
    expect(JSON.stringify(h.db.consentRecord.create.mock.calls)).not.toMatch(
      /sampleFrequency|points|heartRate|summary/,
    );
  });
  it.each([
    { consent: false },
    { noticeVersion: "stale" },
    { phone: "PRIVATE" },
    { points: [[0, 1]] },
    { metrics: { myocarditisRisk: 1 } },
  ])("rejects unsafe/unconsented input before provider %j", async (patch) => {
    const h = fixture(),
      notice = await h.service.ecgInterpretationNotice();
    await expect(
      h.service.interpretEcg(
        "user",
        { ...input, noticeVersion: notice.noticeVersion, ...patch },
        h.gate,
      ),
    ).rejects.toThrow();
    expect(h.fetcher).not.toHaveBeenCalled();
  });
  it("blocks paused writes and disabled gates without sending health data", async () => {
    const h = fixture(),
      n = await h.service.ecgInterpretationNotice();
    vi.stubEnv("BUSINESS_WRITES_PAUSED", "true");
    await expect(
      h.service.interpretEcg(
        "user",
        { ...input, noticeVersion: n.noticeVersion },
        h.gate,
      ),
    ).rejects.toThrow();
    vi.stubEnv("BUSINESS_WRITES_PAUSED", "false");
    h.gate.mockRejectedValue(new Error("disabled"));
    await expect(
      h.service.interpretEcg(
        "user",
        { ...input, noticeVersion: n.noticeVersion },
        h.gate,
      ),
    ).rejects.toThrow();
    expect(h.fetcher).not.toHaveBeenCalled();
  });
  it("requires re-consent after provider model changes", async () => {
    const h = fixture(),
      n = await h.service.ecgInterpretationNotice();
    h.integration.publicConfig.model = "qwen-turbo";
    await expect(
      h.service.interpretEcg(
        "user",
        { ...input, noticeVersion: n.noticeVersion },
        h.gate,
      ),
    ).rejects.toThrow();
    expect(h.fetcher).not.toHaveBeenCalled();
  });
  it("rechecks gate after reply", async () => {
    const h = fixture(),
      n = await h.service.ecgInterpretationNotice();
    h.gate
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error("disabled"));
    await expect(
      h.service.interpretEcg(
        "user",
        { ...input, noticeVersion: n.noticeVersion },
        h.gate,
      ),
    ).rejects.toThrow("disabled");
  });
  it.each([
    "心肌炎风险低",
    "压力指数偏高",
    "波形正常",
    "风险为20%",
    "atrial fibrillation risk",
    "<script>",
    "https://example.invalid",
  ])("rejects unsupported claims %s", (summary) => {
    expect(() =>
      parseEcgReply(JSON.stringify({ ...answer, summary })),
    ).toThrow();
  });
  it("rejects nonmonotonic, out of range and flat samples", () => {
    for (const points of [
      input.points.map(() => [0, 0.4]),
      input.points.map((p, i) => [p[0], i ? 0.4 : 900]),
      input.points.map((p) => [p[0], 0.4]),
    ]) {
      expect(() => parseEcgInput({ ...input, points })).toThrow();
    }
  });
});

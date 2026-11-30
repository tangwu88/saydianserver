// Preloaded only by the isolated cardiovascular preview. All provider I/O is simulated.
const { createRequire } = require("node:module");
const dbUrl =
  "postgresql://health_preview@127.0.0.1:55447/saydian_health_screen_preview";
const model = "qwen-cardio-local-preview";
const key = "local-cardiovascular-fixture";
if (
  process.env.NODE_ENV !== "development" ||
  process.env.HOST !== "127.0.0.1" ||
  process.env.DATABASE_URL !== dbUrl ||
  process.env.WORKER_OUTBOUND_PAUSED !== "true" ||
  process.env.AI_MODEL !== model ||
  process.env.AI_API_KEY !== key
)
  throw Error("An isolated local cardiovascular preview is required");

const fetchLocal = global.fetch;
global.fetch = async (url, req) => {
  if (
    String(url) !==
    "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
  )
    return fetchLocal(url, req);
  if (req?.headers?.authorization !== `Bearer ${key}`)
    throw Error("Unexpected fixture credential");
  const request = JSON.parse(req.body);
  const input = JSON.parse(request.messages[1].content);
  const riskKey = input.risk?.key;
  const metricKey = input.metrics?.[0]?.key;
  const evidenceKey = riskKey || metricKey;
  if (request.model !== model || !input.risk || !evidenceKey)
    return Response.json({}, { status: 400 });
  const summary = riskKey
    ? "本次估算以资料和选用的袖带血压为依据，可展开报告核对测量来源。"
    : "本周期已有可追溯的测量趋势，可以按来源查看对应记录。";
  const content = {
    summary: [{ text: summary, evidence: [evidenceKey] }],
    insights: input.metrics.slice(0, 3).map(({ key }) => ({
      key,
      text: "按相同测量条件记录，可用于后续周期对照。",
      evidence: [key],
    })),
    suggestions: [
      {
        text: "后续保留测量时间与记录来源，便于比较变化。",
        evidence: [evidenceKey],
      },
    ],
    limitations: ["本地模拟报告，用于验收页面、证据和任务流程。"],
  };
  if (!content.insights.length)
    content.insights.push({
      key: evidenceKey,
      text: summary,
      evidence: [evidenceKey],
    });
  return Response.json({
    choices: [
      { finish_reason: "stop", message: { content: JSON.stringify(content) } },
    ],
  });
};

const fromApi = createRequire(require.resolve("../apps/api/package.json"));
const { PrismaClient } = fromApi("@prisma/client");
const {
  MemberHealthAnalysisWorker,
} = require("../apps/worker/dist/member-health-analysis-worker.js");
const { OutboxWorker } = require("../apps/worker/dist/outbox-worker.js");
const db = new PrismaClient({ datasourceUrl: dbUrl });
const scoped = db.$extends({
  query: {
    outboxEvent: {
      findMany({ args, query }) {
        return query({
          ...args,
          where: {
            ...args.where,
            eventId: { startsWith: "member-cardiovascular-analysis:" },
          },
        });
      },
    },
  },
});
const localQueue = new OutboxWorker(
  scoped,
  { set: async () => "OK", del: async () => 1 },
  {},
  undefined,
  undefined,
  undefined,
  undefined,
  new MemberHealthAnalysisWorker(db),
);
let processing = false;
setInterval(async () => {
  if (processing) return;
  processing = true;
  try {
    await localQueue.runOnce();
  } catch {
    console.error("Local cardiovascular task could not be processed");
  } finally {
    processing = false;
  }
}, 800).unref();

import { createHash } from "node:crypto";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";

export const ECG_AI_NOTICE = "cn-ecg-waveform-20261211-v2";
export const ECG_AI_LIMITATION =
  "这是通用 AI 对有限波形摘要的辅助解读，不是完整心电判读或医疗诊断，不能推算设备缺失的疾病风险、精神压力或疲劳指数。如有不适请及时就医。";
export const ECG_AI_DISCLOSURE =
  "您主动开启后，本设备会在您打开有可用波形的心电记录时，将该记录已校准波形的有限采样摘要、采样率、时长及已取得的测量指标发送给阿里云千问模型，用于波形与测量背景的辅助说明。不发送姓名、手机号、邮箱、设备地址、记录编号或测量日期。摘要不能替代完整波形。应用服务端不保存波形请求和模型回复，仅保留授权使用审计；供应商按其服务规则处理请求。结果按当前账号加密保存在手机，再次打开优先展示已有结果。您可在心电详情关闭自动解读并撤回授权，也可清除该记录的本地解读。更换账号或说明、供应商、模型发生变化后需重新确认。本授权不包含疾病风险评分，也不授权其他 AI 功能。";
export const ECG_AI_PROMPT = `你是心电采集说明助手。输入仅为设备校准后的有限原始采样摘要，不是完整心电图，不具备临床诊断能力。只能说明波形摘要的连续性、采样限制和已提供测量指标的用途；不能计算心率或HRV，不能判断健康、正常或异常，不能给任何诊断、疾病、风险、压力、疲劳分数或概率。不能补全缺失数据。不要在输出文本中使用任何数字、百分比、诊断或疾病名称。中文输出严格JSON，只有summary(字符串)、signalNotes(最多3条字符串)、measurementNotes(最多3条字符串)、suggestions(最多3条字符串)。每项简短，不使用Markdown、HTML或链接。建议只涉及静止佩戴、接触电极、查看原始报告和向医生咨询。`;
const metricBounds: Record<string, [number, number]> = {
  heartRate: [20, 250],
  hrv: [1, 500],
  sdnn: [1, 500],
  rmssd: [1, 500],
  qt: [100, 800],
  respiratoryRate: [4, 60],
};
export function ecgNoticeVersion(model: string, endpoint: string): string {
  return (
    ECG_AI_NOTICE +
    "-" +
    createHash("sha256")
      .update(model + "|" + endpoint)
      .digest("hex")
      .slice(0, 16)
  );
}
function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new BadRequestException("无效的心电摘要");
  return input as Record<string, unknown>;
}
function exact(row: Record<string, unknown>, keys: string[]) {
  if (Object.keys(row).some((key) => !keys.includes(key)))
    throw new BadRequestException("心电摘要包含不支持的字段");
}
export function parseEcgInput(input: unknown) {
  const row = object(input);
  exact(row, [
    "consent",
    "noticeVersion",
    "sampleFrequency",
    "sampleCount",
    "points",
    "metrics",
  ]);
  if (row.consent !== true || typeof row.noticeVersion !== "string")
    throw new BadRequestException("请先阅读并明确同意本次心电 AI 授权");
  const frequency = row.sampleFrequency,
    count = row.sampleCount;
  if (
    typeof frequency !== "number" ||
    !Number.isInteger(frequency) ||
    frequency < 50 ||
    frequency > 1000 ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < frequency * 5 ||
    count > frequency * 180
  )
    throw new BadRequestException("需要采样率明确、至少五秒的心电记录");
  if (
    !Array.isArray(row.points) ||
    row.points.length < 16 ||
    row.points.length > 256
  )
    throw new BadRequestException("无效的波形摘要长度");
  let last = -1;
  const points = row.points.map((input) => {
    if (!Array.isArray(input) || input.length !== 2)
      throw new BadRequestException("无效波形点");
    const [index, mv] = input;
    if (
      !Number.isInteger(index) ||
      index <= last ||
      index >= count ||
      typeof mv !== "number" ||
      !Number.isFinite(mv) ||
      Math.abs(mv) > 5
    )
      throw new BadRequestException("无效波形点");
    last = index;
    return [index as number, mv];
  });
  if (
    points[points.length - 1]![0]! - points[0]![0]! < frequency * 4 ||
    Math.max(...points.map((p) => p[1]!)) -
      Math.min(...points.map((p) => p[1]!)) <
      0.02
  )
    throw new BadRequestException("波形摘要不足，请重新采集");
  const rawMetrics = object(row.metrics),
    metrics: Record<string, number> = {};
  exact(rawMetrics, Object.keys(metricBounds));
  for (const [key, value] of Object.entries(rawMetrics)) {
    const [min, max] = metricBounds[key]!;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    )
      throw new BadRequestException("测量指标无效");
    metrics[key] = value;
  }
  return {
    noticeVersion: row.noticeVersion,
    payload: {
      sampleFrequency: frequency,
      sampleCount: count,
      points,
      metrics,
      unit: "mV",
      representation: "ordered_min_max_preview_not_full_ecg",
    },
  };
}
export function parseEcgReply(raw: string) {
  const invalid = () =>
    new ServiceUnavailableException({
      errorKey: "ECG_AI_INVALID_REPLY",
      message: "AI 解读未通过内容校验，请稍后重试；本次没有生成设备风险指数。",
    });
  let row: Record<string, unknown>;
  try {
    // Accept a whole JSON code block, not arbitrary embedded JSON or repairs.
    const trimmed = raw.trim();
    const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(trimmed);
    row = JSON.parse(fenced ? fenced[1]! : trimmed);
  } catch {
    throw invalid();
  }
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    Object.keys(row).some(
      (key) =>
        !["summary", "signalNotes", "measurementNotes", "suggestions"].includes(
          key,
        ),
    )
  )
    throw invalid();
  function text(value: unknown): string {
    const claims = typeof value === "string" ? value
      .replace(/不能替代(?:医生|专业医生|专业医疗|医疗)?(?:的)?(?:诊断|判读)/g, "")
      .replace(/不(?:是|构成|提供)(?:医疗)?诊断/g, "")
      .replace(/不能(?:评估|计算|推算)(?:疾病)?风险(?:或概率|和概率)?/g, "") : value;
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 300 ||
      /[0-9０-９%％<>]|https?:|正常|异常|诊断|心肌炎|冠心病|心律失常|血管硬化|风险|概率|评分|心梗|房颤|压力指数|疲劳指数|normal|abnormal|diagnos|risk|score|disease|percent|probab|fibrillat|infarct|myocard|coronary|arteriosclero/i.test(
        claims as string,
      )
    )
      throw invalid();
    return value.trim();
  }
  function list(value: unknown) {
    if (!Array.isArray(value) || value.length > 3) throw invalid();
    return value.map(text);
  }
  return {
    summary: text(row.summary),
    signalNotes: list(row.signalNotes),
    measurementNotes: list(row.measurementNotes),
    suggestions: list(row.suggestions),
  };
}

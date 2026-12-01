import { sayRingIosHealthDisplayOrClosed } from "@saydian/app-contracts";
import type { Prisma } from "@prisma/client";
import { cardiovascularEnabled } from "./cardiovascular";
import { object } from "./aggregation";
import { HealthScreenError, screenEnabled } from "./policy";

export const CN_CARDIO_PRODUCT = "saydian-app-cn";
export async function cnCardiovascularPolicy(db: Prisma.TransactionClient) {
  const [screen, cardiovascular, setting] = await Promise.all([
    screenEnabled(db),
    cardiovascularEnabled(db),
    db.appSetting.findFirst({
      where: { key: "cn_app_display", public: true },
      select: { value: true },
    }),
  ]);
  const value = object(setting?.value);
  const enabled =
    process.env.DEPLOYMENT_SITE !== "us" &&
    screen &&
    cardiovascular &&
    value.cardiovascularEnabled === true;
  return { enabled, aiEnabled: enabled && value.cardiovascularAiEnabled === true };
}
export async function requireCnCardiovascular(
  db: Prisma.TransactionClient,
  ai = false,
) {
  const policy = await cnCardiovascularPolicy(db);
  if (!policy.enabled || (ai && !policy.aiEnabled))
    throw new HealthScreenError(
      "cn_cardiovascular_disabled",
      ai ? "本APP心血管AI分析暂未开放" : "本APP心血管健康报告暂未开放",
      404,
    );
  return policy;
}

export const CN_CARDIO_NOTICE = "saydian_cn_cardiovascular_analysis";
export async function cnCardiovascularConsent(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const document = await db.globalLegalDocument.findFirst({
    where: {
      documentType: CN_CARDIO_NOTICE,
      locale: "zh-Hans",
      reviewed: true,
      active: true,
      publishedAt: { lte: new Date() },
    },
    orderBy: { publishedAt: "desc" },
  });
  const record = document
    ? await db.consentRecord.findUnique({
        where: {
          userId_documentType_version: {
            userId,
            documentType: CN_CARDIO_NOTICE,
            version: document.version,
          },
        },
      })
    : null;
  return {
    document,
    record,
    granted: !!(document?.contentHtml.trim() && record && !record.withdrawnAt),
    version: document?.version ?? null,
  };
}
export async function requireCnCardiovascularConsent(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const { granted, document, record } = await cnCardiovascularConsent(
    db,
    userId,
  );
  if (!granted || !document || !record)
    throw new HealthScreenError(
      "consent_required",
      "请在APP阅读并同意当前心血管AI分析说明",
    );
  return `${document.version}:${record.acceptedAt.toISOString()}`;
}

export async function cnCardiovascularAllowedMetrics(
  db: Prisma.TransactionClient,
) {
  const row = await db.appSetting.findFirst({
    where: { key: "cn_health_display", public: true },
    select: { value: true },
  });
  const flags = sayRingIosHealthDisplayOrClosed(row?.value).metrics;
  const gated = {
    HEART_RATE: flags.heart_rate,
    HRV: flags.hrv,
    BLOOD_OXYGEN: flags.blood_oxygen,
    TEMPERATURE: flags.body_temperature,
    STRESS: flags.stress,
  };
  return (metric: string) =>
    !(metric in gated) || gated[metric as keyof typeof gated];
}
export async function cnCardiovascularFactsAllowed(
  db: Prisma.TransactionClient,
  facts: unknown,
) {
  const allowed = await cnCardiovascularAllowedMetrics(db);
  const series = object(facts).series;
  return (
    Array.isArray(series) &&
    series.every((row) => allowed(String(object(row).metric)))
  );
}

import type { Prisma } from "@prisma/client";
import {
  currentSleepAnalysisNotice,
  SLEEP_ANALYSIS_NOTICE,
} from "@saydian/app-contracts";
import { CYCLE_AI_NOTICE } from "../cycle/cycle-domain";
import { globalError, globalLocale } from "./global-identity";
import { globalLegalReference } from "./global-legal";

const HEALTH_ANALYSIS_NOTICE = "health_ai_analysis";
const noticeTypes = {
  health: HEALTH_ANALYSIS_NOTICE,
  sleep: SLEEP_ANALYSIS_NOTICE,
  cycle: CYCLE_AI_NOTICE,
} as const;

type NoticeDatabase = Pick<Prisma.TransactionClient, "globalLegalDocument">;
type AnalysisScope = keyof typeof noticeTypes;
type Notice = { version: string; locale: string; path: string };

export async function sayRingRegistrationAnalysisNotices(
  db: NoticeDatabase,
  localeInput: unknown,
) {
  const locale = globalLocale(localeInput);
  const [health, sleepDocuments, cycle] = await Promise.all([
    globalLegalReference(db, HEALTH_ANALYSIS_NOTICE, locale),
    db.globalLegalDocument.findMany({
      where: {
        documentType: SLEEP_ANALYSIS_NOTICE,
        active: true,
        reviewed: true,
        publishedAt: { lte: new Date() },
      },
      orderBy: { publishedAt: "desc" },
    }),
    locale.startsWith("zh")
      ? globalLegalReference(db, CYCLE_AI_NOTICE, "zh-Hans")
      : Promise.resolve(null),
  ]);
  const sleep = currentSleepAnalysisNotice(sleepDocuments, locale);
  const notices: Partial<Record<AnalysisScope, Notice>> = {};
  if (health) notices.health = health;
  if (sleep) {
    notices.sleep = {
      version: sleep.version,
      locale: sleep.locale,
      path: `/api/saydian-app/v2/content/legal/${SLEEP_ANALYSIS_NOTICE}?version=${encodeURIComponent(sleep.version)}&locale=${encodeURIComponent(sleep.locale)}`,
    };
  }
  // The cycle service checks the published Simplified Chinese notice.
  if (cycle?.locale === "zh-Hans") notices.cycle = cycle;
  return notices;
}

export async function recordSayRingRegistrationAnalysis(
  tx: Prisma.TransactionClient,
  userId: string,
  locale: unknown,
  input: unknown,
) {
  if (input === undefined) return;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw globalError(
      400,
      "analysis_consent_invalid",
      "Choose the notices you agree to.",
    );
  }
  const selections = Object.entries(input);
  if (!selections.length) return;
  const notices = await sayRingRegistrationAnalysisNotices(tx, locale);
  const choices = selections.map(([scope, version]) => {
    if (!Object.hasOwn(noticeTypes, scope) || typeof version !== "string") {
      throw globalError(
        400,
        "analysis_consent_invalid",
        "Choose the notices you agree to.",
      );
    }
    const key = scope as AnalysisScope;
    if (notices[key]?.version !== version) {
      throw globalError(
        409,
        "analysis_consent_outdated",
        "Review the current health AI notices before registering.",
      );
    }
    return { key, version };
  });
  const acceptedAt = new Date();
  for (const { key, version } of choices) {
    await tx.consentRecord.create({
      data: {
        userId,
        documentType: noticeTypes[key],
        version,
        acceptedAt,
        source: "say_ring_registration",
      },
    });
    if (key === "health") {
      await tx.healthProfile.create({
        data: {
          userId,
          analysisConsentVersion: version,
          analysisConsentedAt: acceptedAt,
        },
      });
    }
  }
}

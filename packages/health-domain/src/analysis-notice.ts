import type { HealthProfile, Prisma } from "@prisma/client";
import { globalLocale } from "@saydian/app-contracts";

export const HEALTH_ANALYSIS_NOTICE = "health_ai_analysis";
const localeSourcePrefix = "app_health_report:";

type NoticeStore = Pick<Prisma.TransactionClient, "globalLegalDocument">;
type ConsentStore = NoticeStore &
  Pick<Prisma.TransactionClient, "consentRecord">;

export type HealthAnalysisConsentProfile = Pick<
  HealthProfile,
  "analysisConsentVersion" | "analysisConsentedAt" | "analysisConsentWithdrawn"
>;

export function healthAnalysisNoticeLocales(...preferences: unknown[]) {
  const locales = preferences
    .filter(
      (value) =>
        typeof value === "string" &&
        value.trim() &&
        !/^\s*\*(?:\s*[;,]|\s*$)/.test(value),
    )
    .map(globalLocale);
  return [...new Set([...locales, "en"])];
}

export async function findHealthAnalysisNotice(
  db: NoticeStore,
  locales: string[],
) {
  const documents = await db.globalLegalDocument.findMany({
    where: {
      documentType: HEALTH_ANALYSIS_NOTICE,
      locale: { in: locales },
      active: true,
      reviewed: true,
      publishedAt: { lte: new Date() },
    },
    orderBy: { publishedAt: "desc" },
    select: { version: true, locale: true, contentHtml: true },
  });
  return (
    locales
      .map((locale) =>
        documents.find(
          (document) =>
            document.locale === locale && document.contentHtml.trim(),
        ),
      )
      .find(Boolean) ?? null
  );
}

export function healthAnalysisConsentSource(locale: string) {
  return `${localeSourcePrefix}${locale}`;
}

export async function currentHealthAnalysisConsent(
  db: ConsentStore,
  userId: string,
  profile: HealthAnalysisConsentProfile | null,
  accountLocale: unknown,
) {
  if (!profile || profile.analysisConsentWithdrawn) return null;
  const { analysisConsentVersion: version, analysisConsentedAt: acceptedAt } =
    profile;
  if (!version || !acceptedAt) return null;

  const record = await db.consentRecord.findUnique({
    where: {
      userId_documentType_version: {
        userId,
        documentType: HEALTH_ANALYSIS_NOTICE,
        version,
      },
    },
    select: { source: true, withdrawnAt: true },
  });
  if (record?.withdrawnAt) return null;

  // Older records only have the account language. New grants name the language actually accepted.
  const locales = record?.source.startsWith(localeSourcePrefix)
    ? [record.source.slice(localeSourcePrefix.length)]
    : healthAnalysisNoticeLocales(accountLocale);
  const notice = await findHealthAnalysisNotice(db, locales);
  return notice?.version === version ? { version, acceptedAt } : null;
}

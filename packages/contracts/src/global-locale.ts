export const globalLocales = [
  "en",
  "zh-Hans",
  "zh-Hant",
  "de",
  "fr",
  "es",
  "ja",
  "ko",
] as const;
export type GlobalLocale = (typeof globalLocales)[number];

export function globalLocale(value: unknown): GlobalLocale {
  const raw = String(value ?? "en")
    .split(",")[0]!
    .split(";")[0]!
    .trim()
    .replace(/_/g, "-");
  if (/^zh-(TW|HK|MO|Hant)(-|$)/i.test(raw)) return "zh-Hant";
  if (/^zh(-|$)/i.test(raw)) return "zh-Hans";
  return (
    globalLocales.find(
      (locale) => locale.toLowerCase() === raw.toLowerCase(),
    ) ??
    globalLocales.find(
      (locale) => locale === raw.split("-")[0]?.toLowerCase(),
    ) ??
    "en"
  );
}

import {
  CARDIOVASCULAR_QUESTIONS,
  FRAMINGHAM_BMI,
  type CardiovascularAnswers,
  type CardiovascularPressure,
  type CardiovascularRisk,
  type HealthScreenFacts,
} from "@saydian/app-contracts";
import type { Prisma } from "@prisma/client";
import { object } from "./aggregation";
import { HealthScreenError, screenEnabled } from "./policy";

export const CARDIOVASCULAR_KIND = "CARDIOVASCULAR";
export const CARDIOVASCULAR_TEMPLATE = "member-cardiovascular-v1";
export const CARDIOVASCULAR_RISK_EVIDENCE = "framingham_risk";
export const CARDIOVASCULAR_SETTING = "member_cardiovascular_reports";
export const RING_CARDIO_PRODUCT = "say-ring";
export const PRESSURE_WINDOW_DAYS = 90;
const PAIR_WINDOW_MS = 5 * 60_000;

export async function cardiovascularEnabled(db: Prisma.TransactionClient) {
  return (
    process.env.DEPLOYMENT_SITE !== "us" &&
    object(
      (
        await db.appSetting.findUnique({
          where: { key: CARDIOVASCULAR_SETTING },
        })
      )?.value,
    ).enabled === true
  );
}

export async function ringCardiovascularPolicy(db: Prisma.TransactionClient) {
  if ((process.env.DEPLOYMENT_SITE || "cn") !== "cn") {
    return { enabled: false, aiEnabled: false };
  }
  const [screen, cardiovascular, setting] = await Promise.all([
    screenEnabled(db),
    cardiovascularEnabled(db),
    db.appSetting.findFirst({
      where: { key: "say_ring_app_display", public: true },
      select: { value: true },
    }),
  ]);
  const value = object(setting?.value);
  const enabled = screen && cardiovascular && value.cardiovascularEnabled === true;
  return { enabled, aiEnabled: enabled && value.cardiovascularAiEnabled === true };
}

export async function requireRingCardiovascular(db: Prisma.TransactionClient, ai = false) {
  const policy = await ringCardiovascularPolicy(db);
  if (!policy.enabled || (ai && !policy.aiEnabled)) {
    throw new HealthScreenError("ring_cardiovascular_disabled", "Say Ring 心血管功能暂未开放", 404);
  }
  return policy;
}

const coefficients = {
  MALE: {
    age: 3.11296,
    bmi: 0.79277,
    untreated: 1.85508,
    treated: 1.92672,
    smoking: 0.70953,
    diabetes: 0.5316,
    survival: 0.88431,
    mean: 23.9388,
  },
  FEMALE: {
    age: 2.72107,
    bmi: 0.51125,
    untreated: 2.81291,
    treated: 2.88267,
    smoking: 0.61868,
    diabetes: 0.77763,
    survival: 0.94833,
    mean: 26.0145,
  },
};

export function assessCardiovascularRisk(input: {
  evaluatedOn: string;
  age: number | null;
  gender: string | null;
  heightCm: number | null;
  weightKg: number | null;
  answers: CardiovascularAnswers;
  pressure: CardiovascularPressure | null;
  unavailableSelection: boolean;
  restingConfirmed: boolean;
}): CardiovascularRisk {
  const { age, heightCm, weightKg, pressure, answers } = input;
  const sex =
    input.gender === "MALE" || input.gender === "FEMALE" ? input.gender : null;
  const validHeight =
    heightCm !== null && Number.isFinite(heightCm) && heightCm > 0;
  const validWeight =
    weightKg !== null && Number.isFinite(weightKg) && weightKg > 0;
  const bmi =
    validHeight && validWeight ? weightKg / (heightCm / 100) ** 2 : null;
  const issues: CardiovascularRisk["issues"] = [];
  if (
    age === null ||
    age < FRAMINGHAM_BMI.minAge ||
    age > FRAMINGHAM_BMI.maxAge
  )
    issues.push("age_not_supported");
  if (!sex) issues.push("sex");
  if (!validHeight) issues.push("height");
  if (!validWeight) issues.push("weight");
  for (const key of Object.keys(
    CARDIOVASCULAR_QUESTIONS,
  ) as (keyof CardiovascularAnswers)[]) {
    if (answers[key] === null || (key === "priorCvd" && answers.priorCvd))
      issues.push(key);
  }
  if (!pressure)
    issues.push(
      input.unavailableSelection ? "pressure_unavailable" : "blood_pressure",
    );
  else if (pressure.source === "cuff_watch" && !input.restingConfirmed)
    issues.push("resting_confirmation");

  const result: CardiovascularRisk = {
    model: FRAMINGHAM_BMI.id,
    evaluatedOn: input.evaluatedOn,
    status:
      issues.includes("age_not_supported") || answers.priorCvd === true
        ? "NOT_APPLICABLE"
        : "NEEDS_INPUT",
    issues,
    actualAge: age,
    sex,
    bmi: bmi === null ? null : Number(bmi.toFixed(6)),
    pressure,
    risk10yPercent: null,
    riskAge: null,
  };
  if (issues.length || !sex || !bmi || !pressure || age === null) return result;

  const c = coefficients[sex];
  const lp =
    c.age * Math.log(age) +
    c.bmi * Math.log(bmi) +
    (answers.treated ? c.treated : c.untreated) * Math.log(pressure.systolic) +
    c.smoking * Number(answers.smoking) +
    c.diabetes * Number(answers.diabetes);
  // Use the same linear predictor for the same-sex reference person.
  const referenceFactors = c.bmi * Math.log(22.5) + c.untreated * Math.log(125);
  const riskAge = Math.exp((lp - referenceFactors) / c.age);
  const edgeTolerance = 1e-8;
  return {
    ...result,
    status: "READY",
    risk10yPercent: Number(
      (-100 * Math.expm1(Math.log(c.survival) * Math.exp(lp - c.mean))).toFixed(
        10,
      ),
    ),
    riskAge:
      riskAge < FRAMINGHAM_BMI.minAge - edgeTolerance
        ? { kind: "below_range" }
        : riskAge > FRAMINGHAM_BMI.maxAge + edgeTolerance
          ? { kind: "above_range" }
          : { kind: "estimate", years: Math.round(riskAge * 10) / 10 },
  };
}

export type PressureReading = CardiovascularPressure["readings"][number] &
  Pick<CardiovascularPressure, "key" | "source" | "model"> & {
    instrumentKey: string;
  };
export function pressureValues(value: unknown) {
  const { systolic, diastolic } = object(value);
  return typeof systolic === "number" &&
    typeof diastolic === "number" &&
    Number.isFinite(systolic) &&
    Number.isFinite(diastolic) &&
    systolic > diastolic &&
    systolic <= 400 &&
    diastolic > 0 &&
    diastolic <= 300
    ? { systolic, diastolic }
    : null;
}

export function groupPressureReadings(
  readings: PressureReading[],
): CardiovascularPressure[] {
  const seen = new Set<string>();
  const ordered = [...readings]
    .sort(
      (a, b) =>
        b.observedAt.localeCompare(a.observedAt) || a.key.localeCompare(b.key),
    )
    .filter((row) => {
      const fingerprint = `${row.instrumentKey}:${row.observedAt}:${row.systolic}:${row.diastolic}`;
      if (seen.has(fingerprint)) return false;
      seen.add(fingerprint);
      return true;
    });
  const groups: CardiovascularPressure[] = [];
  const paired = new Set<string>();
  const toReading = ({ observedAt, systolic, diastolic }: PressureReading) => ({
    observedAt,
    systolic,
    diastolic,
  });
  for (const [i, row] of ordered.entries()) {
    if (paired.has(row.key)) continue;
    const at = Date.parse(row.observedAt);
    let second: PressureReading | undefined;
    for (let j = i + 1; j < ordered.length; j++) {
      const candidate = ordered[j]!;
      if (at - Date.parse(candidate.observedAt) > PAIR_WINDOW_MS) break;
      if (
        paired.has(candidate.key) ||
        candidate.instrumentKey !== row.instrumentKey
      )
        continue;
      second = candidate;
      paired.add(second.key);
      break;
    }
    const samples = second
      ? [toReading(row), toReading(second)]
      : [toReading(row)];
    groups.push({
      key: row.key,
      source: row.source,
      model: row.model,
      observedAt: row.observedAt,
      systolic:
        samples.reduce((sum, s) => sum + s.systolic, 0) / samples.length,
      diastolic:
        samples.reduce((sum, s) => sum + s.diastolic, 0) / samples.length,
      readings: samples,
    });
  }
  return groups;
}

// The Urion EB1 active measurement path decodes an actual cuff reading.
// Its binding must match the stored member-scoped device key.
export const CARDIOVASCULAR_CUFF_MODELS = ["U19M", "U19S"] as const;
type CuffBinding = {
  id: string;
  userId: string;
  model: string;
  vendor: string;
  hardwareKey: string;
  boundAt: Date;
  unboundAt: Date | null;
  capabilities: unknown;
};
export function cuffWatchPressure(
  row: {
    id: string;
    userId: string;
    observedAt: Date;
    unit: string | null;
    values: unknown;
    sourceModel: string | null;
    sourceOrigin: string | null;
    sourceDeviceKey: string | null;
    sourcePlatform: string;
    sourceMeasurementSource: string | null;
    sourceRawVersion: number | null;
    sourceMetadata: unknown;
    quality: string;
    aggregationKind: string | null;
  },
  binding: CuffBinding | undefined,
): PressureReading | null {
  const model = binding?.model.trim().toUpperCase();
  const metadata = object(row.sourceMetadata);
  if (
    !binding ||
    binding.userId !== row.userId ||
    binding.hardwareKey !== row.sourceDeviceKey ||
    binding.vendor.toLowerCase() !== "urion" ||
    !CARDIOVASCULAR_CUFF_MODELS.some((item) => item === model) ||
    !Array.isArray(binding.capabilities) ||
    !binding.capabilities.includes("manual:blood_pressure") ||
    binding.boundAt > row.observedAt ||
    (binding.unboundAt && binding.unboundAt < row.observedAt) ||
    (row.sourceModel && row.sourceModel.trim().toUpperCase() !== model) ||
    (metadata.vendor && metadata.vendor !== "urion") ||
    (metadata.deviceCategory && metadata.deviceCategory !== "watch") ||
    !["android", "ios"].includes(row.sourcePlatform) ||
    row.sourceOrigin !== "app_measurement" ||
    row.sourceMeasurementSource !== "wearable" ||
    row.sourceRawVersion !== 1 ||
    row.quality !== "VALID" ||
    row.aggregationKind !== null ||
    row.unit?.toLowerCase() !== "mmhg"
  )
    return null;
  const values = pressureValues(row.values);
  return (
    values && {
      ...values,
      key: "watch:" + row.id,
      instrumentKey: "watch:" + binding.id,
      source: "cuff_watch",
      model: model!,
      observedAt: row.observedAt.toISOString(),
    }
  );
}

const trendMetrics = new Set([
  "HEART_RATE",
  "BLOOD_PRESSURE",
  "HRV",
  "BLOOD_OXYGEN",
  "SLEEP",
  "STEPS",
  "BLOOD_LIPIDS",
]);

export function cardiovascularTrends(facts: HealthScreenFacts) {
  const series = facts.series.filter(
    (s) =>
      trendMetrics.has(s.metric) &&
      (s.kind === "reference" ? s.coverageDays : s.eligibleDays) > 0,
  );
  const days = new Set<string>();
  for (const s of series)
    for (const p of s.points)
      if ((s.kind === "reference" ? p.value : p.eligibleValue) !== null)
        days.add(p.date);
  return { series, coverageDays: days.size };
}

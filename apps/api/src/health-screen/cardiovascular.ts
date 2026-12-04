import type {
  MemberCardiovascularProfile,
  MemberHealthAnalysis,
  Prisma,
} from "@prisma/client";
import {
  CARDIOVASCULAR_QUESTIONS,
  type CardiovascularAnswers,
  type CardiovascularProfile,
  type CardiovascularReport,
  type CardiovascularRisk,
  type HealthAnalysisContent,
  type HealthScreenFacts,
} from "@saydian/app-contracts";
import {
  CARDIOVASCULAR_CUFF_MODELS,
  CARDIOVASCULAR_RISK_EVIDENCE,
  CARDIOVASCULAR_TEMPLATE,
  PRESSURE_WINDOW_DAYS,
  HealthScreenError,
  assessCardiovascularRisk,
  authorizeScreen,
  cardiovascularEnabled,
  cardiovascularTrends,
  cuffWatchPressure,
  groupPressureReadings,
  hash,
  object,
  pressureValues,
  screenPeriod,
  ageAt,
  type PressureReading,
  type ScreenRecord,
} from "@saydian/health-domain";

type ScreenMember = Awaited<ReturnType<typeof authorizeScreen>>["member"];
const questions = Object.keys(
  CARDIOVASCULAR_QUESTIONS,
) as (keyof CardiovascularAnswers)[];
const selectionPattern =
  /^(reference|watch):[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

// Newer uploads store the accepted metadata under provenance.
// Existing screen aggregations continue to use their own eligibility rules.
export function cardiovascularTrendRecord(row: ScreenRecord): ScreenRecord {
  const metadata = object(row.sourceMetadata);
  const provenance = object(metadata.provenance);
  return {
    ...row,
    sourceMetadata: {
      ...metadata,
      timeBasis: metadata.timeBasis ?? provenance.timeBasis,
      algorithm: metadata.algorithm ?? provenance.algorithm,
    },
  };
}

export async function requireCardiovascular(tx: Prisma.TransactionClient) {
  if (!(await cardiovascularEnabled(tx)))
    throw new HealthScreenError(
      "cardiovascular_disabled",
      "心血管健康报告尚未开放",
      404,
    );
}

function answersFrom(
  row: MemberCardiovascularProfile | null,
): CardiovascularAnswers {
  return {
    smoking: row?.smoking ?? null,
    diabetes: row?.diabetes ?? null,
    treated: row?.treated ?? null,
    priorCvd: row?.priorCvd ?? null,
  };
}

export function cardiovascularProfileView(
  memberId: string,
  row: MemberCardiovascularProfile | null,
  canEdit: boolean,
): CardiovascularProfile {
  const answers = answersFrom(row);
  const updatedAt = row?.updatedAt.toISOString() ?? null;
  return {
    answers,
    updatedAt,
    revision: hash([memberId, updatedAt, answers]),
    canEdit,
  };
}

export function parseCardiovascularProfile(input: unknown) {
  const { answers: raw, expectedRevision } = object(input);
  const values = object(raw);
  if (
    typeof expectedRevision !== "string" ||
    !/^[a-f0-9]{64}$/.test(expectedRevision) ||
    Object.keys(values).length !== questions.length ||
    questions.some((k) => values[k] !== null && typeof values[k] !== "boolean")
  )
    throw new HealthScreenError(
      "invalid_cardiovascular_profile",
      "请填写四项风险资料，未知项可选不清楚",
      400,
    );
  return { answers: values as CardiovascularAnswers, expectedRevision };
}

export function cardiovascularSelection(input: unknown) {
  const { pressureKey, restingConfirmed, cancerHistory } = object(input);
  if (
    (pressureKey !== undefined &&
      (typeof pressureKey !== "string" ||
        !selectionPattern.test(pressureKey))) ||
    (restingConfirmed !== undefined &&
      ![true, false, "true", "false"].includes(restingConfirmed)) ||
    (cancerHistory !== undefined && ![true, false, 'true', 'false'].includes(cancerHistory))
  )
    throw new HealthScreenError(
      "invalid_pressure_selection",
      "血压记录选择有误",
      400,
    );
  return {
    cancerHistory: cancerHistory === undefined ? null : cancerHistory === true || cancerHistory === 'true',
    pressureKey:
      typeof pressureKey === "string" ? pressureKey.toLowerCase() : undefined,
    restingConfirmed:
      typeof pressureKey === "string" &&
      pressureKey.startsWith("watch:") &&
      (restingConfirmed === true || restingConfirmed === "true"),
  };
}

async function pressureOptions(
  tx: Prisma.TransactionClient,
  member: ScreenMember,
  now: Date,
) {
  const period = screenPeriod(
    PRESSURE_WINDOW_DAYS,
    member.healthProfile?.timezone,
    now,
  );
  const observedAt = { gte: new Date(period.from), lte: now };
  const [references, bindings] = await Promise.all([
    tx.memberHealthReference.findMany({
      where: {
        userId: member.id,
        metric: "BLOOD_PRESSURE",
        unit: "mmHg",
        method: "BLOOD_PRESSURE_MONITOR",
        context: "RESTING",
        voidedAt: null,
        observedAt,
      },
      select: {
        id: true,
        observedAt: true,
        actorId: true,
        actorType: true,
        values: true,
      },
    }),
    tx.deviceBinding.findMany({
      where: {
        userId: member.id,
        vendor: { equals: "Urion", mode: "insensitive" },
        model: {
          in: [...CARDIOVASCULAR_CUFF_MODELS],
          mode: "insensitive",
        },
      },
      select: {
        id: true,
        userId: true,
        hardwareKey: true,
        vendor: true,
        model: true,
        boundAt: true,
        unboundAt: true,
        capabilities: true,
      },
    }),
  ]);
  const readings: PressureReading[] = [];
  for (const row of references) {
    const values = pressureValues(row.values);
    if (values)
      readings.push({
        ...values,
        key: "reference:" + row.id,
        instrumentKey: `reference:${row.actorType}:${row.actorId}`,
        source: "reference",
        model: null,
        observedAt: row.observedAt.toISOString(),
      });
  }
  if (bindings.length) {
    const byKey = new Map(
      bindings.map((binding) => [binding.hardwareKey, binding]),
    );
    const records = await tx.healthRecord.findMany({
      where: {
        userId: member.id,
        metric: "BLOOD_PRESSURE",
        quality: "VALID",
        observedAt,
        aggregationKind: null,
        sourceOrigin: "app_measurement",
        sourceMeasurementSource: "wearable",
        sourceRawVersion: 1,
        sourceDeviceKey: { in: [...byKey.keys()] },
      },
      select: {
        id: true,
        userId: true,
        values: true,
        unit: true,
        observedAt: true,
        quality: true,
        aggregationKind: true,
        sourceOrigin: true,
        sourceModel: true,
        sourcePlatform: true,
        sourceMeasurementSource: true,
        sourceRawVersion: true,
        sourceDeviceKey: true,
        sourceMetadata: true,
      },
    });
    for (const row of records) {
      const reading = cuffWatchPressure(
        row,
        byKey.get(row.sourceDeviceKey ?? ""),
      );
      if (reading) readings.push(reading);
    }
  }
  return groupPressureReadings(readings);
}

export async function cardiovascularAssessment(
  tx: Prisma.TransactionClient,
  member: ScreenMember,
  selection: ReturnType<typeof cardiovascularSelection>,
) {
  const now = new Date();
  const [profile, options] = await Promise.all([
    tx.memberCardiovascularProfile.findUnique({ where: { userId: member.id } }),
    pressureOptions(tx, member, now),
  ]);
  const period = screenPeriod(
    PRESSURE_WINDOW_DAYS,
    member.healthProfile?.timezone,
    now,
  );
  const pressure = selection.pressureKey
    ? (options.find((row) => row.key === selection.pressureKey) ?? null)
    : (options[0] ?? null);
  const visibleOptions = options.slice(0, 12);
  if (pressure && !visibleOptions.some((row) => row.key === pressure.key))
    visibleOptions.push(pressure);
  const answers = answersFrom(profile);
  const heightCm = member.heightCm === null ? null : Number(member.heightCm);
  const weightKg = member.weightKg === null ? null : Number(member.weightKg);
  const risk = assessCardiovascularRisk({
    evaluatedOn: period.dates.at(-1)!,
    age: ageAt(member.birthday, period),
    gender: member.gender,
    heightCm,
    weightKg,
    answers,
    pressure,
    unavailableSelection: !!selection.pressureKey && !pressure,
    restingConfirmed: selection.restingConfirmed,
    cancerHistory: selection.cancerHistory,
  });
  return {
    snapshot: {
      risk,
      answers,
      heightCm,
      weightKg,
      restingConfirmed: selection.restingConfirmed,
    },
    pressureOptions: visibleOptions,
  };
}

export function prepareCardiovascularReport(
  facts: HealthScreenFacts,
  assessment: Awaited<ReturnType<typeof cardiovascularAssessment>>,
) {
  const trends = cardiovascularTrends(facts);
  const { snapshot } = assessment;
  const scopedFacts = {
    ...facts,
    ...trends,
    dataDigest: hash([
      CARDIOVASCULAR_TEMPLATE,
      facts.period,
      trends.series,
      snapshot,
    ]),
  };
  const evidence = trends.series.map(({ key, label }) => ({ key, label }));
  if (snapshot.risk.status === "READY")
    evidence.unshift({
      key: CARDIOVASCULAR_RISK_EVIDENCE,
      label: "Framingham 风险评估",
    });
  return { facts: scopedFacts, evidence };
}

export function serializeCardiovascularReport(
  row: MemberHealthAnalysis,
): CardiovascularReport {
  const { risk, answers, heightCm, weightKg } =
    row.cardiovascularSnapshot as unknown as CardiovascularReport["basis"] & {
      risk: CardiovascularRisk;
    };
  return {
    id: row.id,
    status: row.status as CardiovascularReport["status"],
    createdAt: row.createdAt.toISOString(),
    generatedAt: row.generatedAt?.toISOString() ?? null,
    period: row.period as unknown as HealthScreenFacts["period"],
    inputDigest: row.inputDigest,
    risk,
    basis: { answers, heightCm, weightKg },
    evidence: row.evidenceIndex as unknown as { key: string; label: string }[],
    content:
      row.status === "READY"
        ? (row.content as unknown as HealthAnalysisContent)
        : null,
    failureReason:
      row.status === "FAILED" || row.status === "REVOKED"
        ? "分析未完成，次数已按规则退回"
        : null,
  };
}

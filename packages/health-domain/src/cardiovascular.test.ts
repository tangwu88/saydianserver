import { describe, expect, it } from "vitest";
import {
  assessCardiovascularRisk,
  cuffWatchPressure,
  groupPressureReadings,
  type PressureReading,
} from "./cardiovascular";
import { framingham30yPercent } from "./framingham-30y";

const observedAt = "2026-11-30T01:00:00.000Z";
const reading: PressureReading = {
  key: "reference:a",
  instrumentKey: "reference:first",
  observedAt,
  systolic: 125,
  diastolic: 78,
  model: null,
  source: "reference",
};
const answers = {
  smoking: false,
  diabetes: false,
  treated: false,
  priorCvd: false,
};
const input = {
  evaluatedOn: "2026-11-30",
  age: 30,
  gender: "FEMALE",
  heightCm: 180,
  weightKg: 22.5 * 1.8 ** 2,
  answers,
  pressure: groupPressureReadings([reading])[0]!,
  restingConfirmed: false,
  unavailableSelection: false,
};

describe("Framingham general CVD BMI model", () => {
  // FHS gencardio_bmi.xls, Sheet_2 C14/C17 and Sheet2 D28:G28, Sheet3 D35:G35.
  it.each([
    ["FEMALE", false, 1.0801167676829593, 30],
    ["FEMALE", true, 1.5094153510678776, 34.0],
    ["MALE", false, 1.77611311514575, 30],
    ["MALE", true, 2.500868554244895, 33.5],
  ] as const)(
    "matches the official workbook for %s treated=%s",
    (gender, treated, percent, years) => {
      const result = assessCardiovascularRisk({
        ...input,
        gender,
        answers: { ...answers, treated },
      });
      expect(result.risk10yPercent).toBeCloseTo(percent, 10);
      expect(result.riskAge).toEqual({ kind: "estimate", years });
    },
  );

  it("matches the planning example and keeps the reference ages at the model boundaries", () => {
    const result = assessCardiovascularRisk({
      ...input,
      gender: "MALE",
      age: 45,
      heightCm: 180,
      weightKg: 25.4 * 1.8 ** 2,
      pressure: { ...input.pressure, systolic: 135 },
    });
    expect(result.riskAge).toEqual({ kind: "estimate", years: 48.6 });
    expect(result.risk10yPercent).toBeCloseTo(7.7254411562, 9);
    expect(assessCardiovascularRisk({ ...input, age: 74 }).riskAge).toEqual({
      kind: "estimate",
      years: 74,
    });
    expect(
      assessCardiovascularRisk({
        ...input,
        age: 74,
        answers: { ...answers, diabetes: true, smoking: true },
      }).riskAge,
    ).toEqual({ kind: "above_range" });
    expect(
      assessCardiovascularRisk({
        ...input,
        pressure: { ...input.pressure, systolic: 110 },
      }).riskAge,
    ).toEqual({ kind: "below_range" });
  });

  it("distinguishes missing inputs, age limits and prior disease", () => {
    expect(
      assessCardiovascularRisk({
        ...input,
        heightCm: null,
        answers: { ...answers, smoking: null, priorCvd: null },
        pressure: null,
        unavailableSelection: true,
      }),
    ).toMatchObject({
      status: "NEEDS_INPUT",
      issues: ["height", "smoking", "priorCvd", "pressure_unavailable"],
      riskAge: null,
      risk10yPercent: null,
    });
    for (const age of [19, 75, Number.NaN])
      expect(assessCardiovascularRisk({ ...input, age }).status).toBe(
        "NOT_APPLICABLE",
      );
    expect(
      assessCardiovascularRisk({
        ...input,
        answers: { ...answers, priorCvd: true },
      }),
    ).toMatchObject({ status: "NOT_APPLICABLE", risk10yPercent: null });
    expect(
      assessCardiovascularRisk({
        ...input,
        pressure: { ...input.pressure, source: "cuff_watch" },
      }).issues,
    ).toEqual(["resting_confirmation"]);
  });
});

describe("Framingham 2009 30-year full CVD BMI model", () => {
  it("matches the official workbook's cached example with competing mortality", () => {
    expect(framingham30yPercent({ age: 50, male: true, systolic: 125, bmi: 22.5,
      smoking: false, treated: false, diabetes: false })).toBeCloseTo(31.03755034277904, 10);
  });
  // Independently evaluated from the official XLS hazard/survival columns.
  it.each([
    [20, 'FEMALE', 1.8958208057405512], [20, 'MALE', 3.2284860587105717],
    [25, 'FEMALE', 3.476695291666377], [25, 'MALE', 5.8751984277501865],
    [29, 'FEMALE', 5.176343108660513], [29, 'MALE', 8.672006786426342],
  ] as const)('age %s %s has a distinct labelled long-term result', (age, gender, percent) => {
    const result = assessCardiovascularRisk({ ...input, age, gender, cancerHistory: false });
    expect(result).toMatchObject({ status: 'READY', horizonYears: 30, risk10yPercent: null, riskAge: null });
    expect(result.risk30yPercent).toBeCloseTo(percent, 9);
  });
  it("never treats unknown eligibility as no cancer and does not affect adult snapshots", () => {
    for (const cancerHistory of [undefined, null]) {
      expect(assessCardiovascularRisk({ ...input, age: 25, cancerHistory })).toMatchObject({
        status: 'NEEDS_INPUT', issues: ['cancer_history'], risk30yPercent: null });
    }
    for (const extra of [{ cancerHistory: true }, { cancerHistory: false, answers: { ...answers, priorCvd: true } }]) {
      expect(assessCardiovascularRisk({ ...input, age: 25, ...extra }).status).toBe('NOT_APPLICABLE');
    }
    expect(assessCardiovascularRisk({ ...input, cancerHistory: true })).toEqual(assessCardiovascularRisk(input));
    expect(assessCardiovascularRisk({ ...input, age: 25, cancerHistory: false, heightCm: null }).status).toBe('NEEDS_INPUT');
    const high = assessCardiovascularRisk({ ...input, age: 25, gender: 'MALE', cancerHistory: false,
      weightKg: 32 * 1.8 ** 2, pressure: { ...input.pressure, systolic: 160 },
      answers: { ...answers, smoking: true, treated: true, diabetes: true } });
    expect(high.risk30yPercent).toBeCloseTo(60.076574751426435, 9);
  });
});

describe("blood pressure source evidence", () => {
  it("averages distinct nearby readings from the same source", () => {
    const [latest, other] = groupPressureReadings([
      {
        ...reading,
        observedAt: "2026-11-30T00:59:00.000Z",
        key: "reference:b",
        systolic: 130,
        diastolic: 80,
      },
      { ...reading, key: "reference:duplicate" },
      {
        ...reading,
        instrumentKey: "reference:second",
        key: "reference:c",
        systolic: 190,
        diastolic: 95,
      },
      reading,
    ]);
    expect(latest).toMatchObject({ systolic: 127.5, diastolic: 79 });
    expect(latest?.readings).toHaveLength(2);
    expect(other?.systolic).toBe(190);
  });

  it("accepts the bound Urion measurement protocol and rejects mismatched, estimated and historical values", () => {
    const sample = {
      id: "bp",
      userId: "one",
      observedAt: new Date(observedAt),
      unit: "mmHg",
      values: { systolic: 126, diastolic: 80 },
      sourceModel: "U19S",
      sourceDeviceKey: "member-scoped",
      sourcePlatform: "android",
      sourceOrigin: "app_measurement",
      sourceMeasurementSource: "wearable",
      sourceRawVersion: 1,
      quality: "VALID",
      aggregationKind: null,
      sourceMetadata: {},
    };
    const binding = {
      id: "bound",
      userId: "one",
      model: "U19S",
      vendor: "Urion",
      hardwareKey: "member-scoped",
      boundAt: new Date("2026-11-01"),
      unboundAt: null,
      capabilities: ["manual:blood_pressure"],
    };
    expect(cuffWatchPressure(sample, binding)).toMatchObject({
      source: "cuff_watch",
      model: "U19S",
      systolic: 126,
    });
    for (const update of [
      { unit: "kPa" },
      { quality: "UNKNOWN" },
      { sourceDeviceKey: "unbound" },
      { sourceModel: "R8" },
      { sourceOrigin: "watch_history" },
      { sourceMeasurementSource: "manual" },
      { sourceRawVersion: 2 },
      { values: { systolic: 20, diastolic: 90 } },
      { sourceMetadata: { vendor: "yucheng", deviceCategory: "ring" } },
    ])
      expect(cuffWatchPressure({ ...sample, ...update }, binding)).toBeNull();
    expect(cuffWatchPressure(sample, { ...binding, userId: "two" })).toBeNull();
    expect(cuffWatchPressure(sample, { ...binding, model: "U19" })).toBeNull();
    expect(cuffWatchPressure(sample, undefined)).toBeNull();
  });
});

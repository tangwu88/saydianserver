import type { HealthScreenPeriod, HealthScreenSeries } from './health-screen';
import type { HealthScreenDays, MemberAnalysisResult } from "./health-screen";

export const CARDIOVASCULAR_QUESTIONS = {
  smoking: "目前是否吸烟",
  diabetes: "是否已确诊糖尿病",
  treated: "是否正在服用降压药",
  priorCvd: "是否曾确诊心血管疾病",
} as const;
export type CardiovascularQuestion = keyof typeof CARDIOVASCULAR_QUESTIONS;
export type CardiovascularAnswers = Record<
  CardiovascularQuestion,
  boolean | null
>;
export interface CardiovascularProfile {
  answers: CardiovascularAnswers;
  revision: string;
  updatedAt: string | null;
  canEdit: boolean;
}
export interface CardiovascularProfileInput {
  answers: CardiovascularAnswers;
  expectedRevision: string;
}

export const FRAMINGHAM_BMI = {
  id: "framingham-general-cvd-bmi-2008-v1",
  label: "Framingham 2008 · BMI 版",
  source:
    "https://www.framinghamheartstudy.org/fhs-for-researchers/fhs-risk-functions/cardiovascular-disease-10-year-risk/",
  referenceAgeSource: "https://www.cdc.gov/mmwr/volumes/70/wr/mm7001a1.htm",
  minAge: 30,
  maxAge: 74,
} as const;

export const FRAMINGHAM_30Y_BMI = {
  id: 'framingham-general-cvd-bmi-2009-30y-v1',
  label: 'Framingham 2009 · BMI · 30年',
  source: 'https://www.framinghamheartstudy.org/fhs-for-researchers/fhs-risk-functions/cardiovascular-disease-30-year-risk/',
  minAge: 20, maxAge: 59,
} as const;

export interface CardiovascularPressure {
  key: string;
  source: "reference" | "cuff_watch";
  model: string | null;
  observedAt: string;
  systolic: number;
  diastolic: number;
  readings: { observedAt: string; systolic: number; diastolic: number }[];
}
export interface CardiovascularRisk {
  model: typeof FRAMINGHAM_BMI.id | typeof FRAMINGHAM_30Y_BMI.id;
  horizonYears?: 10 | 30;
  risk30yPercent?: number | null;
  evaluatedOn: string;
  status: "READY" | "NEEDS_INPUT" | "NOT_APPLICABLE";
  issues: (
    | CardiovascularQuestion
    | "age_not_supported"
    | "sex"
    | "height"
    | "weight"
    | "blood_pressure"
    | "pressure_unavailable"
    | "resting_confirmation"
    | "cancer_history"
  )[];
  actualAge: number | null;
  sex: "MALE" | "FEMALE" | null;
  bmi: number | null;
  pressure: CardiovascularPressure | null;
  risk10yPercent: number | null;
  riskAge:
    | { kind: "estimate"; years: number }
    | { kind: "below_range" | "above_range" }
    | null;
}

export interface CardiovascularReport extends Omit<
  MemberAnalysisResult,
  "ruleVersion"
> {
  risk: CardiovascularRisk;
  basis: {
    answers: CardiovascularAnswers;
    heightCm: number | null;
    weightKg: number | null;
  };
  evidence: { key: string; label: string }[];
}
export interface CardiovascularShareCard {
  date: string;
  age: number | "<30" | ">74" | null;
  risk10yPercent: number | null;
  risk30yPercent?: number | null;
  insight: { zh: string; en: string } | null;
}
export interface CardiovascularView {
  trends?: { period: HealthScreenPeriod; series: HealthScreenSeries[] };
  shareCard?: CardiovascularShareCard | null;
  risk: CardiovascularRisk;
  pressureOptions: CardiovascularPressure[];
  inputDigest: string;
  report: CardiovascularReport | null;
  reportStale: boolean;
  availability: {
    canGenerate: boolean;
    reasons: string[];
    credits: number;
    creditBypass: boolean;
  };
}
export interface CardiovascularQuery {
  days: HealthScreenDays;
  cancerHistory?: boolean;
  pressureKey?: string;
  restingConfirmed?: boolean;
}
export interface CardiovascularReportInput extends CardiovascularQuery {
  inputDigest: string;
  requestKey: string;
}
export interface CardiovascularTransport {
  profile(
    memberId: string,
    signal: AbortSignal,
  ): Promise<CardiovascularProfile>;
  saveProfile(
    memberId: string,
    input: CardiovascularProfileInput,
  ): Promise<CardiovascularProfile>;
  riskAge(
    memberId: string,
    query: CardiovascularQuery,
    signal: AbortSignal,
  ): Promise<CardiovascularView>;
  generate(
    memberId: string,
    input: CardiovascularReportInput,
  ): Promise<CardiovascularReport>;
  report(
    memberId: string,
    id: string,
    signal: AbortSignal,
  ): Promise<CardiovascularReport>;
}

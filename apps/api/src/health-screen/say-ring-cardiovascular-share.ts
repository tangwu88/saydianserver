import type { CardiovascularShareCard, CardiovascularView, HealthScreenSeries } from "@saydian/app-contracts";
import { CARDIOVASCULAR_RISK_EVIDENCE } from "@saydian/health-domain";

// The model chooses what to discuss through its evidence references. Public
// sentences describe that evidence without exposing the private report prose.
const publicObservations: Record<string, NonNullable<CardiovascularShareCard["insight"]>> = {
  BLOOD_PRESSURE: {
    zh: "这段时间，我留下了血压记录，方便以后回看变化。",
    en: "I kept a record of my blood pressure so I can look back at changes over time.",
  },
  HEART_RATE: {
    zh: "我记下了这段时间的心率，想多了解自己的日常节奏。",
    en: "I tracked my heart rate to get to know my everyday rhythms.",
  },
  SLEEP: {
    zh: "我留意了这段时间的睡眠，想多了解自己的休息习惯。",
    en: "I looked back at my sleep to get to know my rest habits.",
  },
  STEPS: {
    zh: "我记录了这段时间的步数，留下一些日常活动的足迹。",
    en: "I tracked my steps as a little record of how I moved this period.",
  },
  [CARDIOVASCULAR_RISK_EVIDENCE]: {
    zh: "这次评估参考了我的静息血压，给日后回顾留一份记录。",
    en: "This estimate used my resting blood pressure as a reference for future check-ins.",
  },
};

export function cardiovascularShareCard(
  view: CardiovascularView, records: HealthScreenSeries[], allowInsight: boolean,
): CardiovascularShareCard | null {
  const { risk, report } = view;
  const age = risk.status === "READY" && risk.riskAge;
  const content = allowInsight && !view.reportStale && report?.status === "READY" ? report.content : null;
  const series = new Map(records.map((entry) => [entry.key, entry.metric]));
  const evidence = (content ? [...content.summary, ...content.insights] : []).flatMap((entry) => entry.evidence);
  const insight = evidence.map((key) => publicObservations[series.get(key) ?? key]).find(Boolean) ?? null;
  const longRisk = risk.status === 'READY' && risk.horizonYears === 30 ? risk.risk30yPercent ?? null : null;
  if (!age && !insight && longRisk === null) return null;
  return {
    date: risk.evaluatedOn,
    age: !age ? null : age.kind === "estimate" ? age.years : age.kind === "below_range" ? "<30" : ">74",
    risk10yPercent: age ? risk.risk10yPercent : null,
    ...(longRisk === null ? {} : { risk30yPercent: longRisk }),
    insight,
  };
}

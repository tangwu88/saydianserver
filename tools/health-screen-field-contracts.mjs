// Reviewed against the domain and API contracts. No captured health data.
const text = { type: "string" },
  id = { type: "string", format: "uuid" },
  count = { type: "integer", minimum: 0 },
  flag = { type: "boolean" },
  nullableNumber = { type: ["number", "null"] },
  nullableText = { type: ["string", "null"] };
const obj = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: true,
});
const list = (items) => ({ type: "array", items });
const withOptional = (schema, properties) => ({
  ...schema, properties: { ...schema.properties, ...properties },
});
const period = obj({
  days: { enum: [7, 30, 90] },
  timezone: text,
  from: text,
  to: text,
  dates: list(text),
});
const score = withOptional(obj({
  version: { type: ["integer", "null"] },
  title: nullableText,
  total: nullableNumber,
  reason: nullableText,
  items: list(
    withOptional(obj({
      key: text,
      label: text,
      score: nullableNumber,
      value: nullableNumber,
      reason: nullableText,
      basis: text,
      referenceUrl: text,
      count,
      days: count,
      weight: { type: "number" },
    }), { trendOnly: flag, unit: text }),
  ),
}), { calculateTotal: flag });
const statement = obj({ text, evidence: list(text) }),
  content = obj({
    summary: list(statement),
    insights: list(obj({ key: text, text, evidence: list(text) })),
    suggestions: list(statement),
    limitations: list(text),
  });
const nullable = (s) => ({ oneOf: [s, { type: "null" }] });
const analysis = obj({
  id,
  status: { enum: ["QUEUED", "GENERATING", "READY", "FAILED", "REVOKED"] },
  createdAt: text,
  generatedAt: nullableText,
  period,
  inputDigest: text,
  ruleVersion: nullableNumber,
  content: nullable(content),
  failureReason: nullableText,
});
const series = obj({
  kind: { enum: ["device", "reference"] },
  key: text,
  metric: text,
  label: text,
  group: text,
  unit: text,
  semantics: text,
  count,
  eligibleCount: count,
  coverageDays: count,
  eligibleDays: count,
  latest: nullableNumber,
  latestAt: nullableText,
  average: nullableNumber,
  eligibleAverage: nullableNumber,
  sources: list(text),
  exclusions: { type: "object" },
  points: list(
    obj({
      date: text,
      value: nullableNumber,
      eligibleValue: nullableNumber,
      count,
      eligibleCount: count,
    }),
  ),
});
const screen = obj({
  member: obj({
    id,
    memberNo: count,
    nickname: text,
    gender: text,
    age: nullableNumber,
    weightKg: {type:"number"},heightCm:nullableNumber,
  }),
  period,
  recordCount: count,
  unusableRecordCount: count,
  eligibleRecordCount: count,
  coverageDays: count,
  lastMeasuredAt: nullableText,
  dataUpdatedAt: nullableText,
  series: list(series),
  qualityCounts: { type: "object" },
  score,
  dataDigest: text,
  analysis: nullable(analysis),
  analysisStale: flag,
  cardiovascularEnabled: flag,
  availability: obj({
    canGenerate: flag,
    reasons: list(text),
    credits: count,
    consentBypass: flag,
    creditBypass: flag,
  }),
  fetchedAt: text,
});
const records = obj({
  items: list(
    obj({
      id,
      metric: text,
      measuredAt: text,
      uploadedAt: text,
      quality: text,
      source: text,
      sourceModel: nullableText,
      unavailableReason: nullableText,
      values: list(
        obj({
          key: text,
          label: text,
          value: { type: "number" },
          unit: text,
          reason: nullableText,
        }),
      ),
    }),
  ),
  nextCursor: nullableText,
});
const rules = withOptional(obj({
  title: { type: "string", minLength: 1, maxLength: 120 },
  description: { type: "string", maxLength: 2000 },
  items: {
    type: "array",
    minItems: 1,
    maxItems: 23,
    items: withOptional(obj({
      key: text,
      label: text,
      weight: { type: "number", minimum: 0, maximum: 100 },
      required: flag,
      minDays: { type: "integer", minimum: 1, maximum: 90 },
      minSamples: { type: "integer", minimum: 1, maximum: 100000 },
      minAge: nullableNumber,
      maxAge: nullableNumber,
      gender: { enum: ["ANY", "MALE", "FEMALE"] },
      allowedOrigins: list(text),

      bands: list(
        obj({
          min: nullableNumber,
          max: nullableNumber,
          score: { type: "number", minimum: 0, maximum: 100 },
        }),
      ),
      basis: text,
      referenceUrl: text,
    }), { trendOnly: flag, referenceUnit: text }),
  },
}), { calculateTotal: flag });
const version = obj({
  id,
  version: count,
  status: { enum: ["DRAFT", "PUBLISHED", "ARCHIVED"] },
  rules,
  createdAt: text,
  updatedAt: text,
  publishedAt: nullableText,
});
const source =
  "apps/api/src/health-screen/health-screen.service.ts; packages/contracts/src/health-screen.ts; packages/health-domain/src/policy.ts; apps/api/src/health-screen/health-screen.database.test.ts";
const record = (requestSchema, responseSchema) => ({
  status: "request-reviewed",
  requestSchema,
  requestExample: null,
  responseSchema,
  responseExample: null,
  contentType: "application/json",
  source,
  note: "健康统计/确定性评分/独立异步分析；实际权限和授权由服务端检查。结构复核与本地合成验收不代表真实千问或生产验收。",
});
const referenceInput = obj({
  metric: {
    enum: [
      "BLOOD_GLUCOSE",
      "URIC_ACID",
      "BLOOD_LIPIDS",
      "BLOOD_PRESSURE",
      "HEART_RATE",
      "BLOOD_OXYGEN",
      "TEMPERATURE",
    ],
  },
  measuredAt: { type: "string", format: "date-time" },
  unit: text,
  values: { type: "object", additionalProperties: { type: "number" } },
  method: {
    enum: [
      "GLUCOSE_METER",
      "URIC_ACID_METER",
      "LIPID_METER",
      "BLOOD_PRESSURE_MONITOR",
      "PULSE_OXIMETER",
      "THERMOMETER",
      "LAB_REPORT",
    ],
  },
  context: { enum: ["FASTING", "AFTER_MEAL_2H", "RANDOM", "RESTING"] },
  requestKey: id,
});
const referenceRow = obj({
  id,
  metric: text,
  measuredAt: text,
  unit: text,
  values: { type: "object", additionalProperties: { type: "number" } },
  method: text,
  context: text,
  createdAt: text,
  voidedAt: nullableText,
  voidReason: nullableText,
});
export const healthScreenFieldContracts = {};
for (const controller of [
  "AdminHealthScreenController",
  "PartnerHealthScreenController",
]) {
  healthScreenFieldContracts[controller + ".availability"] = record(
    null,
    obj({ enabled: flag }),
  );
  healthScreenFieldContracts[controller + ".updates"] = record(
    null,
    obj({ groups: list(obj({ group: text, count, updatedAt: text })) }),
  );
  healthScreenFieldContracts[controller + ".updates"].query = {
    days: { schema: { enum: ["7", "30", "90"] }, required: false },
  };
  healthScreenFieldContracts[controller + ".references"] = record(
    null,
    obj({ items: list(referenceRow), nextCursor: nullableText }),
  );
  healthScreenFieldContracts[controller + ".references"].query = {
    cursor: { schema: id, required: false },
  };
  healthScreenFieldContracts[controller + ".saveReference"] = record(
    referenceInput,
    referenceRow,
  );
  healthScreenFieldContracts[controller + ".voidReference"] = record(
    obj({ reason: { type: "string", minLength: 5, maxLength: 200 } }),
    referenceRow,
  );
  healthScreenFieldContracts[controller + ".load"] = record(null, screen);
  healthScreenFieldContracts[controller + ".load"].query = {
    days: {
      schema: { enum: ["7", "30", "90"] },
      example: "7",
      required: false,
    },
  };
  healthScreenFieldContracts[controller + ".records"] = record(null, records);
  healthScreenFieldContracts[controller + ".records"].query = {
    days: {
      schema: { enum: ["7", "30", "90"] },
      example: "90",
      required: false,
    },
    metric: { schema: text, example: "HEART_RATE", required: false },
    cursor: { schema: id, required: false },
    reason: { schema: text, required: false },
  };
  healthScreenFieldContracts[controller + ".generate"] = record(
    obj({
      days: { enum: [7, 30, 90] },
      inputDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
      requestKey: id,
    }),
    analysis,
  );
  healthScreenFieldContracts[controller + ".result"] = record(null, analysis);
}
healthScreenFieldContracts["HealthScoreRulesController.list"] = record(
  null,
  obj({ enabled: flag, cardiovascularEnabled: nullable(flag), items: list(version) }),
);
healthScreenFieldContracts["HealthScoreRulesController.save"] = record(
  obj({ id, rules }, []),
  version,
);
healthScreenFieldContracts["HealthScoreRulesController.settings"] = record(
  obj({ enabled: flag }),
  obj({ enabled: flag }),
);
healthScreenFieldContracts["HealthScoreRulesController.cardiovascularSettings"] = record(
  obj({ enabled: flag }), obj({ enabled: flag }),
);
healthScreenFieldContracts["HealthScoreRulesController.preview"] = record(
  { ...obj({ memberId: id, sample: { const: "adult_sleep" }, days: { enum: [7, 30, 90] } }, ["days"]),
    oneOf: [{ required: ["memberId"] }, { required: ["sample"] }] },
  obj({ preview: { const: true }, score }),
);
healthScreenFieldContracts["HealthScoreRulesController.publish"] = record(
  obj({
    reviewed: { const: true },
    expectedUpdatedAt: { type: "string", format: "date-time" },
  }),
  version,
);

const profileFields={name:text,gender:{enum:["MALE","FEMALE","UNSPECIFIED"]},birthday:nullableText,weightKg:nullableNumber,heightCm:nullableNumber};
const gate=obj({memberNo:count,revision:text,profile:obj(profileFields),missing:list({enum:["name","gender","birthday","weightKg"]}),canComplete:flag,suggestedName:text});
for(const owner of ["AdminHealthScreenController","PartnerHealthScreenController"])healthScreenFieldContracts[owner+".profile"]=record(null,gate);
healthScreenFieldContracts["AdminHealthScreenController.completeProfile"]=record(obj({...profileFields,expectedRevision:text},[]),gate);
for(const method of ["load","records","updates","generate","result","references","saveReference","voidReference"])healthScreenFieldContracts["OwnHealthScreenController."+method]=healthScreenFieldContracts["AdminHealthScreenController."+method];
healthScreenFieldContracts["OwnHealthScreenController.profileGate"]=record(null,gate);
healthScreenFieldContracts["OwnHealthScreenController.completeProfile"]=record(obj({...profileFields,expectedRevision:text},[]),gate);
healthScreenFieldContracts["OwnHealthScreenController.logout"]=record(obj({},[]),obj({loggedOut:flag}));

const answers = obj(Object.fromEntries(
  ["smoking", "diabetes", "treated", "priorCvd"].map((key) => [key, nullable(flag)]),
));
const hash = { type: "string", pattern: "^[a-f0-9]{64}$" };
const cardiacProfile = obj({ answers, revision: hash, updatedAt: nullableText, canEdit: flag });
const reading = { observedAt: text, systolic: { type: "number" }, diastolic: { type: "number" } };
const pressure = obj({
  ...reading, key: text, source: { enum: ["reference", "cuff_watch"] }, model: nullableText, readings: list(obj(reading)),
});
const cardiacRisk = obj({
  model: text,
  evaluatedOn: text,
  status: { enum: ["READY", "NEEDS_INPUT", "NOT_APPLICABLE"] },
  issues: list(text),
  actualAge: nullableNumber,
  sex: { enum: ["MALE", "FEMALE", null] },
  bmi: nullableNumber,
  pressure: nullable(pressure),
  risk10yPercent: nullableNumber,
  riskAge: nullable({
    oneOf: [
      obj({ kind: { const: "estimate" }, years: { type: "number" } }),
      obj({ kind: { enum: ["below_range", "above_range"] } }),
    ],
  }),
});
const { ruleVersion: _ruleVersion, ...cardiacReportProperties } = analysis.properties;
cardiacRisk.properties.horizonYears = { enum: [10, 30] };
cardiacRisk.properties.risk30yPercent = nullableNumber;
const cardiacReport = obj({
  ...cardiacReportProperties,
  risk: cardiacRisk,
  basis: obj({ answers, heightCm: nullableNumber, weightKg: nullableNumber }),
  evidence: list(obj({ key: text, label: text })),
});
for (const controller of ["AdminHealthScreenController", "PartnerHealthScreenController", "OwnHealthScreenController"]) {
  healthScreenFieldContracts[controller + ".cardiovascularProfile"] = record(null, cardiacProfile);
  healthScreenFieldContracts[controller + ".saveCardiovascularProfile"] = record(obj({ answers, expectedRevision: hash }), cardiacProfile);
  const riskRoute = record(null, obj({
    risk: cardiacRisk, pressureOptions: list(pressure), inputDigest: hash, report: nullable(cardiacReport), reportStale: flag,
    availability: obj({ canGenerate: flag, reasons: list(text), credits: count, creditBypass: flag }),
  }));
  riskRoute.query = {
    days: { schema: { enum: ["7", "30", "90"] }, required: false },
    pressureKey: { schema: text, required: false },
    restingConfirmed: { schema: { enum: ["true", "false"] }, required: false },
    cancerHistory: { schema: { enum: ["true", "false"] }, required: false },
  };
  healthScreenFieldContracts[controller + ".cardiovascularRiskAge"] = riskRoute;
  healthScreenFieldContracts[controller + ".generateCardiovascular"] = record(obj({
    days: { enum: [7, 30, 90] }, inputDigest: hash, requestKey: id, pressureKey: text, restingConfirmed: flag, cancerHistory: flag,
  }, ["days", "inputDigest", "requestKey"]), cardiacReport);
  healthScreenFieldContracts[controller + ".cardiovascularReport"] = record(null, cardiacReport);
}
const secret={type:"string",minLength:64,maxLength:64};
healthScreenFieldContracts["ScreenLoginController.options"]=record(null,obj({enabled:flag}));
healthScreenFieldContracts["ScreenLoginController.session"]=record(obj({},[]),obj({token:secret,expiresAt:text}));
healthScreenFieldContracts["ScreenLoginController.qr"]=record(obj({},[]),obj({qr:text,scanUrl:text,poll:secret,match:text,expiresAt:text}));
healthScreenFieldContracts["ScreenLoginController.result"]=record(obj({poll:secret}),{oneOf:[obj({status:{const:"pending"}}),obj({status:{const:"approved"},token:secret,expiresAt:text})]});
healthScreenFieldContracts["ScreenLoginController.cancel"]=record(obj({poll:secret}),obj({cancelled:flag}));
healthScreenFieldContracts["ScreenScanController.scan"]=record(obj({scan:secret}),obj({match:text,expiresAt:text}));
healthScreenFieldContracts["ScreenScanController.approve"]=record(obj({scan:secret}),obj({approved:flag}));
rules.properties.items.items.properties.referenceUnit=text;

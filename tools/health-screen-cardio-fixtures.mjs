import { createHash } from "node:crypto";

const scenarios = [
  ["资料齐全", 45, "MALE"],
  ["仅戒指趋势", 41, "FEMALE"],
  ["缺少可靠血压", 55, "FEMALE"],
  ["已有心血管病史", 64, "MALE"],
];
const version = "cardiovascular-local-preview-v1";

export async function seedCardiovascularFixtures(db, partnerId) {
  const setting = await db.appSetting.findUnique({
    where: { key: "member_cardiovascular_reports" },
  });
  if (setting?.value?.enabled !== true) return [];
  const now = new Date();
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const documented = await db.globalLegalDocument.upsert({
    where: {
      documentType_version_locale: {
        documentType: "health_ai_analysis",
        version,
        locale: "zh-Hans",
      },
    },
    update: {},
    create: {
      documentType: "health_ai_analysis",
      version,
      locale: "zh-Hans",
      title: "本地心血管报告模拟分析说明",
      contentHtml: "<p>使用合成数据和本地模拟响应验收报告流程。</p>",
      reviewed: true,
      active: true,
      publishedAt: now,
    },
  });
  const members = [];
  for (const [i, [label, age, gender]] of scenarios.entries()) {
    const id = `aef20810-3011-4000-a000-0000000000${10 + i}`;
    const name = "心血管预览 · " + label;
    const mobile = `199000079${10 + i}`;
    const existing = await db.user.findUnique({
      where: { id },
      select: { nickname: true },
    });
    if (existing && existing.nickname !== name)
      throw Error("Fixture identifier collision");
    const answers = {
      smoking: false,
      diabetes: false,
      treated: false,
      priorCvd: i === 3,
    };
    await db.user.upsert({
      where: { id },
      update: {},
      create: {
        id,
        nickname: name,
        mobile: "+86" + mobile,
        mobileVerifiedAt: now,
        partnerId,
        gender,
        birthday: new Date(`${Number(day.slice(0, 4)) - age}-01-01`),
        heightCm: i === 1 ? null : i === 0 ? 180 : 166,
        weightKg: i === 0 ? 82.3 : 64,
        locale: "zh-Hans",
        healthProfile: {
          create: {
            screenName: name,
            timezone: "Asia/Shanghai",
            analysisConsentedAt: documented.publishedAt,
            analysisConsentVersion: version,
          },
        },
        ...(i === 1 ? {} : { cardiovascularProfile: { create: answers } }),
      },
    });
    await db.reportCreditLedger.upsert({
      where: { idempotencyKey: `${version}:${id}` },
      update: {},
      create: {
        userId: id,
        type: "ADMIN_ADJUSTMENT",
        delta: 8,
        balanceAfter: 8,
        sourceType: "local_preview",
        sourceId: id,
        idempotencyKey: `${version}:${id}`,
      },
    });
    await db.healthRecord.createMany({
      data: Array.from({ length: 14 }, (_, index) => ({
        userId: id,
        clientRecordId: `${version}:${day}:${index}`,
        metric: "HEART_RATE",
        observedAt: new Date(+now - index * 86400000),
        timezoneOffsetMinutes: 480,
        values: { bpm: 70 + (index % 5) },
        unit: "bpm",
        quality: "VALID",
        sourcePlatform: "synthetic-local-preview",
        sourceOrigin: "watch_history",
        sourceModel: "合成戒指",
        sourceMetadata: { timeBasis: "sdk" },
      })),
      skipDuplicates: true,
    });
    if (i === 0 || i === 3) {
      await db.memberHealthReference.createMany({
        data: [136, 134].map((systolic, index) => ({
          userId: id,
          metric: "BLOOD_PRESSURE",
          unit: "mmHg",
          values: { systolic, diastolic: 82 - 2 * index },
          method: "BLOOD_PRESSURE_MONITOR",
          context: "RESTING",
          observedAt: new Date(+now - index * 120000),
          actorType: "MEMBER",
          actorId: id,
          requestKey: `${version}:${id}:${day}:bp:${index}`,
          inputDigest: "synthetic-local-preview",
        })),
        skipDuplicates: true,
      });
    }
    if (i === 2) {
      await db.healthRecord.createMany({
        data: [
          {
            userId: id,
            clientRecordId: `${version}:${day}:estimated-bp`,
            metric: "BLOOD_PRESSURE",
            observedAt: now,
            timezoneOffsetMinutes: 480,
            unit: "mmHg",
            values: { systolic: 125, diastolic: 77 },
            quality: "UNKNOWN",
            sourcePlatform: "synthetic-local-preview",
            sourceOrigin: "app_measurement",
            sourceModel: "合成光学手环",
          },
        ],
        skipDuplicates: true,
      });
    }
    if (i === 0) {
      const hardwareKey = createHash("sha256")
        .update(`${id}:urion:local-preview-u19s`)
        .digest("hex");
      const binding = await db.deviceBinding.upsert({
        where: { hardwareKey },
        update: {},
        create: {
          hardwareKey,
          userId: id,
          vendor: "Urion",
          model: "U19S",
          displayName: "合成 U19S",
          capabilities: ["metric:blood_pressure", "manual:blood_pressure"],
          boundAt: new Date(+now - 6 * 86400000),
        },
      });
      await db.healthRecord.createMany({
        data: [
          {
            userId: id,
            clientRecordId: `${version}:${day}:cuff`,
            metric: "BLOOD_PRESSURE",
            observedAt: new Date(+now - 5 * 86400000),
            timezoneOffsetMinutes: 480,
            values: { systolic: 133, diastolic: 80 },
            unit: "mmHg",
            quality: "VALID",
            sourcePlatform: "android",
            sourceModel: "U19S",
            sourceOrigin: "app_measurement",
            sourceMeasurementSource: "wearable",
            sourceRawVersion: 1,
            deviceBindingId: binding.id,
            sourceDeviceKey: hardwareKey,
          },
        ],
        skipDuplicates: true,
      });
    }
    members.push({ id, label, mobile });
  }
  return members;
}

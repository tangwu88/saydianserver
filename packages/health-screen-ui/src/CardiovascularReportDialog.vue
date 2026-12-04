<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { Close, FirstAidKit, TrendCharts } from "@element-plus/icons-vue";
import {
  CARDIOVASCULAR_QUESTIONS,
  FRAMINGHAM_BMI,
  FRAMINGHAM_30Y_BMI,
  type CardiovascularAnswers,
  type CardiovascularPressure,
  type CardiovascularProfile,
  type CardiovascularQuery,
  type CardiovascularQuestion,
  type CardiovascularRisk,
  type CardiovascularTransport,
  type CardiovascularView,
  type HealthScreenDays,
} from "@saydian/app-contracts";
import { accessStatus } from "./member-access";

const props = defineProps<{
  memberId: string;
  days: HealthScreenDays;
  timezone: string;
  refreshKey: string;
  suspended: boolean;
  transport: CardiovascularTransport;
  errorMessage: (error: unknown) => string;
}>();
const emit = defineEmits<{
  close: [];
  "edit-basics": [];
  "add-pressure": [];
  evidence: [keys: string[]];
  denied: [error: unknown];
}>();
const questions = Object.entries(CARDIOVASCULAR_QUESTIONS) as [
  CardiovascularQuestion,
  string,
][];
const profile = ref<CardiovascularProfile | null>(null);
const answers = ref<CardiovascularAnswers | null>(null);
const view = ref<CardiovascularView | null>(null);
const period = ref(props.days);
const pressureKey = ref("");
const resting = ref(false);
const cancerHistory = ref<boolean | undefined>();
const loading = ref(false);
const saving = ref(false);
const generating = ref(false);
const confirm = ref(false);
const error = ref("");
const dialog = ref<HTMLElement>();
const closeButton = ref<HTMLButtonElement>();
const questionnaire = ref<HTMLDetailsElement>();
let active = true;
let request: AbortController | undefined;
const lifetime = new AbortController();
let pollTimer: ReturnType<typeof setInterval>;
let polling = false;
let requestKey = "";
let requestedDigest = "";
let returnFocus: HTMLElement | null = null;

const query = computed<CardiovascularQuery>(() => ({
  days: period.value,
  ...(pressureKey.value ? { pressureKey: pressureKey.value } : {}),
  ...(resting.value ? { restingConfirmed: true } : {}),
  ...(cancerHistory.value !== undefined ? { cancerHistory: cancerHistory.value } : {}),
}));
const risk = computed(() => view.value?.risk);
const report = computed(() => view.value?.report);
const reportPending = computed(
  () =>
    report.value?.status === "QUEUED" || report.value?.status === "GENERATING",
);
const latestReady = computed(
  () => report.value?.status === "READY" && !view.value?.reportStale,
);
const canGenerate = computed(
  () =>
    view.value?.availability.canGenerate &&
    !loading.value &&
    !generating.value &&
    !reportPending.value &&
    !latestReady.value,
);
const dirty = computed(() =>
  questions.some(
    ([key]) => answers.value?.[key] !== profile.value?.answers[key],
  ),
);

const date = (value: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    timeZone: props.timezone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const number = (value: number) =>
  new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: 1,
  }).format(value);
const riskAge = (value: CardiovascularRisk) => {
  if (!value.riskAge) return "—";
  if (value.riskAge.kind === "estimate")
    return number(value.riskAge.years) + " 岁";
  return value.riskAge.kind === "below_range"
    ? `低于 ${FRAMINGHAM_BMI.minAge} 岁`
    : `高于 ${FRAMINGHAM_BMI.maxAge} 岁`;
};
const percent = (value: number | null) =>
  value === null
    ? "—"
    : value < 0.01
      ? "低于 0.01%"
      : value > 99.99
        ? "高于 99.99%"
        : value.toFixed(2) + "%";
const pressureLabel = (p: CardiovascularPressure) =>
  p.source === "reference"
    ? "手动参考 · 血压计"
    : `腕式气泵 · ${p.model || "袖带实测"}`;
const pressureValue = (p: CardiovascularPressure) =>
  `${number(p.systolic)}/${number(p.diastolic)} mmHg`;
const answerLabel = (value: boolean | null) =>
  value === null ? "不清楚" : value ? "是" : "否";
const issueLabel = (issue: CardiovascularRisk["issues"][number]) =>
  ({
    age_not_supported: "20–29 岁适用30年模型，30–74 岁适用10年模型。",
    cancer_history: cancerHistory.value === true ? "已记录癌症病史，此模型不适用。" : "请确认本次长期风险评估适用条件。",
    sex: "请完善会员性别资料。",
    height: "请补充身高以计算 BMI。",
    weight: "请补充体重以计算 BMI。",
    blood_pressure: "近 90 天缺少可用的静息血压。",
    pressure_unavailable: "所选血压已不可用，请改选或补录。",
    resting_confirmation: "请核对所选手表记录的静息测量条件。",
    smoking: "请填写当前吸烟情况。",
    diabetes: "请填写糖尿病确诊情况。",
    treated: "请填写降压药使用情况。",
    priorCvd:
      profile.value?.answers.priorCvd === true
        ? "已记录既往心血管疾病，此模型适用于首次风险评估。"
        : "请填写既往心血管病史。",
  })[issue];
const evidenceLabel = (keys: string[]) =>
  keys
    .map(
      (key) =>
        report.value?.evidence.find((item) => item.key === key)?.label || "",
    )
    .filter(Boolean)
    .join("、");

function failure(e: unknown) {
  if (
    !active ||
    (e as { name?: string })?.name === "AbortError" ||
    (e as { code?: string })?.code === "ERR_CANCELED"
  )
    return;
  const status = accessStatus(e);
  if (
    status?.status === 401 ||
    status?.status === 428 ||
    (status?.status === 403 &&
      ["forbidden", "member_unavailable"].includes(
        status.data?.errorKey || "",
      )) ||
    status?.data?.errorKey === "member_unavailable"
  ) {
    profile.value = null;
    answers.value = null;
    view.value = null;
    emit("denied", e);
  } else {
    if (status?.data?.errorKey === "cardiovascular_disabled") {
      profile.value = null;
      answers.value = null;
      view.value = null;
    }
    error.value = props.errorMessage(e);
  }
}
async function loadProfile() {
  try {
    const result = await props.transport.profile(
      props.memberId,
      lifetime.signal,
    );
    if (active) {
      profile.value = result;
      answers.value = { ...result.answers };
    }
  } catch (e) {
    failure(e);
  }
}
async function loadView(reset = false) {
  request?.abort();
  const current = new AbortController();
  request = current;
  loading.value = true;
  if (reset) view.value = null;
  try {
    const result = await props.transport.riskAge(
      props.memberId,
      query.value,
      current.signal,
    );
    if (active && request === current) view.value = result;
  } catch (e) {
    if (request === current) failure(e);
  } finally {
    if (active && request === current) loading.value = false;
  }
}
function reload() {
  error.value = "";
  if (!profile.value) void loadProfile();
  void loadView();
}
async function saveProfile() {
  if (!answers.value || !profile.value?.canEdit) return;
  saving.value = true;
  error.value = "";
  try {
    const result = await props.transport.saveProfile(props.memberId, {
      answers: { ...answers.value },
      expectedRevision: profile.value.revision,
    });
    if (active) {
      profile.value = result;
      answers.value = { ...result.answers };
      await loadView();
    }
  } catch (e) {
    failure(e);
    if (accessStatus(e)?.status === 409) await loadProfile();
  } finally {
    if (active) saving.value = false;
  }
}

async function generate() {
  const snapshot = view.value;
  if (!snapshot || !canGenerate.value) return;
  const params = query.value;
  const digest = snapshot.inputDigest;
  confirm.value = false;
  generating.value = true;
  error.value = "";
  if (requestedDigest !== digest) {
    requestedDigest = digest;
    requestKey = crypto.randomUUID();
  }
  try {
    const result = await props.transport.generate(props.memberId, {
      ...params,
      inputDigest: digest,
      requestKey,
    });
    if (!active) return;
    if (query.value === params && view.value?.inputDigest === digest) {
      view.value = { ...view.value, report: result, reportStale: false };
      if (result.status === "READY") await loadView();
    }
    requestKey = "";
    requestedDigest = "";
  } catch (e) {
    if (query.value === params) {
      failure(e);
      if (accessStatus(e)?.status === 409) await loadView();
    }
  } finally {
    if (active) generating.value = false;
  }
}
async function poll() {
  const previous = report.value;
  if (
    !previous ||
    !reportPending.value ||
    loading.value ||
    polling ||
    document.hidden ||
    props.suspended
  )
    return;
  polling = true;
  try {
    const result = await props.transport.report(
      props.memberId,
      previous.id,
      lifetime.signal,
    );
    if (!active || !view.value || report.value?.id !== previous.id) return;
    view.value = { ...view.value, report: result };
    if (!reportPending.value) await loadView();
  } catch (e) {
    if (report.value?.id === previous.id) {
      failure(e);
      if ([403, 404].includes(accessStatus(e)?.status || 0) && view.value) {
        view.value = { ...view.value, report: null, reportStale: false };
        await loadView();
      }
    }
  } finally {
    polling = false;
  }
}
function showQuestionnaire() {
  if (questionnaire.value) {
    questionnaire.value.open = true;
    questionnaire.value.scrollIntoView({ block: "nearest" });
    questionnaire.value.querySelector<HTMLElement>("select, summary")?.focus();
  }
}
function confirmPressure(checked: boolean) {
  if (checked && risk.value?.pressure)
    pressureKey.value = risk.value.pressure.key;
  resting.value = checked;
}
function keydown(event: KeyboardEvent) {
  if (props.suspended) return;
  if (event.key === "Escape") {
    event.stopPropagation();
    event.preventDefault();
    if (confirm.value) confirm.value = false;
    else emit("close");
  }
  if (event.key === "Tab") {
    const nodes = [
      ...(dialog.value?.querySelectorAll<HTMLElement>(
        "button:not(:disabled), summary, select:not(:disabled), a[href], input:not(:disabled)",
      ) || []),
    ].filter((node) => node.getClientRects().length > 0);
    const first = nodes[0],
      last = nodes.at(-1);
    if (!dialog.value?.contains(document.activeElement)) {
      (event.shiftKey ? last : first)?.focus();
      event.preventDefault();
    } else if (event.shiftKey && document.activeElement === first) {
      last?.focus();
      event.preventDefault();
    } else if (!event.shiftKey && document.activeElement === last) {
      first?.focus();
      event.preventDefault();
    }
  }
}
watch(query, () => {
  confirm.value = false;
  error.value = "";
  void loadView(true);
});
watch(() => props.memberId, () => { cancerHistory.value = undefined; });
watch(
  () => props.refreshKey,
  () => {
    if (!props.suspended) void loadView();
  },
);
watch(
  () => props.suspended,
  async (hidden) => {
    if (hidden) return;
    await loadView();
    closeButton.value?.focus();
  },
);
onMounted(async () => {
  returnFocus = document.activeElement as HTMLElement;
  document.addEventListener("keydown", keydown, true);
  void loadProfile();
  void loadView();
  pollTimer = setInterval(() => void poll(), 3000);
  await nextTick();
  closeButton.value?.focus();
});
onBeforeUnmount(() => {
  active = false;
  request?.abort();
  lifetime.abort();
  document.removeEventListener("keydown", keydown, true);
  clearInterval(pollTimer);
  returnFocus?.focus();
});
</script>

<template>
  <div
    v-show="!suspended"
    class="cardio-overlay"
    @click.self="emit('close')"
  >
    <section
      ref="dialog"
      class="cardio-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cardiovascular-title"
    >
      <header class="cardio-header">
        <div>
          <h2 id="cardiovascular-title"><FirstAidKit /> 心血管健康报告</h2>
          <p>心血管风险年龄 · AI 测量趋势解读</p>
        </div>
        <button
          ref="closeButton"
          class="cardio-close"
          type="button"
          aria-label="关闭心血管健康报告"
          @click="emit('close')"
        >
          <Close />
        </button>
      </header>
      <div class="cardio-content">
        <div v-if="error" class="cardio-error" role="alert">
          {{ error }}
          <button type="button" @click="reload">重新载入</button>
        </div>
        <p v-if="!view && loading" class="cardio-loading" role="status">
          正在读取风险资料与测量记录…
        </p>

        <section
          v-if="view && risk"
          class="cardio-section"
          aria-labelledby="cardiovascular-risk-title"
        >
          <div class="cardio-heading">
            <h3 id="cardiovascular-risk-title">心血管风险评估</h3>
            <span>{{ risk.horizonYears === 30 ? FRAMINGHAM_30Y_BMI.label : FRAMINGHAM_BMI.label }}</span>
          </div>
          <div class="risk-cards">
            <article>
              <span>实际年龄</span
              ><strong>{{
                risk.actualAge === null ? "—" : risk.actualAge + " 岁"
              }}</strong>
            </article>
            <article v-if="risk.horizonYears !== 30" class="risk-age">
              <span>估算风险年龄</span><strong>{{ riskAge(risk) }}</strong>
            </article>
            <article>
              <span>{{ risk.horizonYears === 30 ? '30 年长期首次心血管事件风险' : '10 年首次心血管事件风险' }}</span
              ><strong>{{ percent(risk.horizonYears === 30 ? risk.risk30yPercent ?? null : risk.risk10yPercent) }}</strong>
            </article>
          </div>
          <p v-if="risk.status === 'READY'" class="cardio-note">
            {{ risk.horizonYears === 30 ? '长期风险估算，不估算心血管年龄。评估日' : '风险年龄对应同性别参考人群中的同等预测风险。评估日' }}
            {{ risk.evaluatedOn }}。
          </p>
          <div v-else class="cardio-callout">
            <strong>{{
              risk.status === "NOT_APPLICABLE"
                ? "当前资料不适用此模型"
                : "补充资料后可估算风险年龄"
            }}</strong>
            <ul>
              <li v-for="issue in risk.issues" :key="issue">
                {{ issueLabel(issue) }}
              </li>
            </ul>
            <div v-if="profile?.canEdit" class="cardio-actions">
              <button
                v-if="
                  risk.issues.includes('height') ||
                  risk.issues.includes('weight')
                "
                type="button"
                @click="emit('edit-basics')"
              >
                完善身高与体重
              </button>
              <button
                v-if="questions.some(([k]) => profile?.answers[k] === null)"
                type="button"
                @click="showQuestionnaire"
              >
                补充风险资料
              </button>
            </div>
          </div>
          <label v-if="risk.horizonYears === 30" class="pressure-toolbar">
            本次适用条件：目前是否已被确诊癌症？
            <select v-model="cancerHistory">
              <option :value="undefined">不清楚／尚未确认</option>
              <option :value="false">否</option>
              <option :value="true">是</option>
            </select>
            <small>本模型适用于无心血管疾病或癌症人群，仅用于本次评估。</small>
          </label>
          <div class="pressure-toolbar">
            <label>
              采用的血压
              <select v-model="pressureKey" @change="resting = false">
                <option value="">自动选择最近记录</option>
                <option
                  v-if="
                    pressureKey &&
                    !view.pressureOptions.some((p) => p.key === pressureKey)
                  "
                  :value="pressureKey"
                >
                  该记录已不可用
                </option>
                <option
                  v-for="p in view.pressureOptions"
                  :key="p.key"
                  :value="p.key"
                >
                  {{ pressureValue(p) }} · {{ pressureLabel(p) }} ·
                  {{ date(p.observedAt) }}
                </option>
              </select>
            </label>
            <button type="button" @click="emit('add-pressure')">
              录入血压
            </button>
          </div>
          <template v-if="risk.pressure">
            <p class="cardio-note">
              {{ pressureValue(risk.pressure) }} ·
              {{ pressureLabel(risk.pressure) }} ·
              {{ date(risk.pressure.observedAt) }} ·
              {{
                risk.pressure.readings.length === 1
                  ? "单次测量"
                  : "两次测量均值"
              }}
            </p>
            <label
              v-if="risk.pressure.source === 'cuff_watch'"
              class="resting-check"
            >
              <input
                type="checkbox"
                :checked="resting"
                @change="
                  confirmPressure(($event.target as HTMLInputElement).checked)
                "
              />
              已核对该组手表读数为静息袖带测量
            </label>
          </template>
          <details class="cardio-details">
            <summary>查看计算依据</summary>
            <p v-if="risk.bmi !== null">
              本次 BMI 为 {{ number(risk.bmi) }} kg/m²。
            </p>
            <ul v-if="risk.pressure">
              <li v-for="(p, i) in risk.pressure.readings" :key="i">
                {{ date(p.observedAt) }} · {{ number(p.systolic) }}/{{
                  number(p.diastolic)
                }}
                mmHg
              </li>
            </ul>
            <p>
              以出生日期、性别、BMI、静息收缩压和风险资料计算。原研究采用坐姿上臂袖带测量。模型基于美国人群，尚未针对赛电中国会员校准，结果供健康管理参考。
            </p>
            <a
              :href="risk.horizonYears === 30 ? FRAMINGHAM_30Y_BMI.source : FRAMINGHAM_BMI.source"
              target="_blank"
              rel="noopener noreferrer"
              >Framingham 官方公式</a
            >
            <a
              :href="FRAMINGHAM_BMI.referenceAgeSource"
              target="_blank"
              rel="noopener noreferrer"
            >
              参考年龄定义
            </a>
          </details>
        </section>

        <details
          v-if="profile && answers"
          ref="questionnaire"
          class="cardio-section cardio-details"
        >
          <summary>风险资料</summary>
          <form @submit.prevent="saveProfile">
            <div class="cardio-questions">
              <label v-for="[key, label] in questions" :key="key">
                {{ label }}
                <select
                  v-model="answers[key]"
                  :disabled="!profile.canEdit || saving"
                >
                  <option :value="null">不清楚</option>
                  <option :value="true">是</option>
                  <option :value="false">否</option>
                </select>
              </label>
            </div>
            <p class="cardio-note">
              既往病史包括冠心病、卒中或短暂性脑缺血发作、外周动脉疾病、心力衰竭等。
            </p>
            <button
              v-if="profile.canEdit"
              type="submit"
              :disabled="saving || !dirty"
            >
              {{ saving ? "正在保存…" : "保存风险资料" }}
            </button>
            <p v-else class="cardio-note">
              可由会员本人或总管理员更新风险资料。
            </p>
          </form>
        </details>

        <section v-if="view" class="cardio-section">
          <div class="cardio-heading">
            <h3><TrendCharts /> AI 心血管健康分析</h3>
            <select
              v-model.number="period"
              aria-label="AI 趋势周期"
              :disabled="generating"
            >
              <option :value="7">近 7 天</option>
              <option :value="30">近 30 天</option>
              <option :value="90">近 90 天</option>
            </select>
          </div>
          <p v-if="reportPending" role="status" class="cardio-note">
            正在生成专项分析…
          </p>
          <p v-else-if="report?.failureReason" class="cardio-note">
            {{ report.failureReason }}，可重新生成。
          </p>
          <template v-if="report?.content">
            <p v-if="view.reportStale" class="cardio-callout" role="status">
              风险资料、血压或趋势已有更新。以下为上次分析，可重新生成。
            </p>
            <p class="cardio-note">
              生成于 {{ date(report.generatedAt || report.createdAt) }} · 近
              {{ report.period.days }} 天
            </p>
            <template
              v-for="group in [
                { title: '趋势摘要', items: report.content.summary },
                { title: '指标解读', items: report.content.insights },
                { title: '下一步记录', items: report.content.suggestions },
              ]"
              :key="group.title"
            >
              <h4>{{ group.title }}</h4>
              <ul class="report-items">
                <li v-for="(item, i) in group.items" :key="i">
                  {{ item.text }}
                  <button
                    v-if="
                      !view.reportStale &&
                      period === days &&
                      item.evidence.some((key) => key !== 'framingham_risk')
                    "
                    type="button"
                    class="evidence-link"
                    @click="emit('evidence', item.evidence)"
                  >
                    {{ evidenceLabel(item.evidence) }}
                  </button>
                  <small v-else>{{ evidenceLabel(item.evidence) }}</small>
                </li>
              </ul>
            </template>
            <details class="cardio-details">
              <summary>报告依据与局限</summary>
              <p v-if="report.risk.status === 'READY'">
                <template v-if="report.risk.horizonYears === 30">当时的30年长期风险 {{ percent(report.risk.risk30yPercent ?? null) }}。</template>
                <template v-else>当时的估算风险年龄 {{ riskAge(report.risk) }} · 10 年风险 {{ percent(report.risk.risk10yPercent) }}。</template>
              </p>
              <p v-if="report.risk.pressure">
                当时的血压 {{ pressureValue(report.risk.pressure) }} ·
                {{ pressureLabel(report.risk.pressure) }} ·
                {{ date(report.risk.pressure.observedAt) }}
              </p>
              <ul v-if="report.basis?.answers">
                <li v-for="[key, label] in questions" :key="key">
                  {{ label }} · {{ answerLabel(report.basis.answers[key]) }}
                </li>
              </ul>
              <p v-for="item in report.content.limitations" :key="item">
                {{ item }}
              </p>
            </details>
          </template>
          <p
            v-else-if="!reportPending && !report?.failureReason"
            class="cardio-note"
          >
            点击生成后，可查看本周期的趋势解读和对应证据。
          </p>
          <template v-if="!latestReady">
            <ul v-if="view.availability.reasons.length" class="cardio-note">
              <li v-for="reason in view.availability.reasons" :key="reason">
                {{ reason }}
              </li>
            </ul>
            <button
              v-if="!confirm"
              class="cardio-primary"
              type="button"
              :disabled="!canGenerate"
              @click="confirm = true"
            >
              {{
                generating
                  ? "正在提交…"
                  : view.reportStale
                    ? "重新生成 AI 心血管分析"
                    : "生成 AI 心血管分析"
              }}
            </button>
            <div v-else class="cardio-callout">
              <p>
                将发送近 {{ period }} 天的去标识化统计及可用的风险评估至千问。
              </p>
              <p v-if="!view.availability.creditBypass">
                新报告使用 1 次健康报告次数，当前可用
                {{ view.availability.credits }} 次。
              </p>
              <div class="cardio-actions">
                <button type="button" @click="confirm = false">取消</button>
                <button
                  class="cardio-primary"
                  type="button"
                  :disabled="!canGenerate"
                  @click="generate"
                >
                  确认生成
                </button>
              </div>
            </div>
          </template>
        </section>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cardio-overlay {
  position: fixed;
  inset: 0;
  z-index: 92;
  display: grid;
  place-items: center;
  padding: clamp(8px, 3vw, 24px);
  background: rgb(0 9 18 / 76%);
}
.cardio-dialog {
  width: min(100%, 850px);
  max-height: calc(100dvh - clamp(16px, 6vw, 48px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #367296;
  border-radius: 20px;
  background: #091f33;
  color: #eefaff;
  box-shadow: 0 24px 92px rgb(0 7 19 / 60%);
}
.cardio-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 20px clamp(16px, 4vw, 28px);
  background: linear-gradient(120deg, #124168, #0a2540 80%);
  border-bottom: 1px solid #28516d;
}
h2,
h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}
h2 {
  font-size: clamp(19px, 3.5vw, 25px);
}
h3 {
  font-size: 17px;
}
h4 {
  margin: 16px 0 8px;
}
h2 svg,
h3 svg {
  width: 1.2em;
  height: 1.2em;
  color: #53e3f4;
  flex: none;
}
.cardio-header p {
  margin: 6px 0 0;
  color: #a9ccdf;
  font-size: 13px;
}
.cardio-content {
  overflow-y: auto;
  padding: clamp(12px, 3vw, 24px);
  overscroll-behavior: contain;
}
.cardio-section {
  padding: clamp(12px, 3vw, 18px);
  background: #0c2a45;
  border: 1px solid #225574;
  border-radius: 13px;
}
.cardio-section + .cardio-section {
  margin-top: 12px;
}
.cardio-heading,
.pressure-toolbar,
.cardio-actions {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
.cardio-heading span {
  color: #a8c6d8;
  font-size: 12px;
}
.risk-cards,
.cardio-questions {
  display: grid;
  gap: 9px;
  margin: 12px 0;
}
.risk-cards {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.cardio-questions {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.risk-cards article {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: 6px;
  padding: clamp(9px, 2vw, 15px);
  background: #103755;
  border: 1px solid #2c5871;
  border-radius: 10px;
}
.risk-cards span {
  font-size: 12px;
  color: #bdd4e3;
}
.risk-cards strong {
  font-size: clamp(17px, 4vw, 30px);
  line-height: 1.2;
}
.risk-cards .risk-age {
  border-color: #35bcd0;
  background: #103d59;
}
.risk-age strong {
  color: #86f4ef;
}
.cardio-dialog label {
  display: grid;
  gap: 5px;
  font-size: 13px;
}
.cardio-dialog select {
  width: 100%;
  min-width: 0;
  padding: 8px;
  color: #eefaff;
  border: 1px solid #3c708d;
  border-radius: 7px;
  background: #0a2339;
  color-scheme: dark;
}
.cardio-heading select {
  width: auto;
}
.pressure-toolbar {
  align-items: end;
  margin-top: 12px;
}
.pressure-toolbar label {
  flex: 1 1 220px;
  min-width: 0;
}
.cardio-dialog .resting-check {
  display: flex;
  align-items: center;
  margin: 7px 0;
  color: #c7e4f1;
}
.resting-check input {
  accent-color: #28c7dc;
}
.cardio-dialog button {
  padding: 7px 12px;
  min-height: 38px;
  border: 1px solid #35738d;
  border-radius: 7px;
  background: #113852;
  color: #e0f7ff;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.cardio-dialog button:disabled {
  opacity: 0.55;
  cursor: default;
}
.cardio-dialog button:hover:not(:disabled) {
  border-color: #6bcde0;
}
.cardio-dialog :is(button, label, a, summary, select):focus-visible {
  outline: 2px solid #7feaff;
  outline-offset: 3px;
}
.cardio-dialog .cardio-close {
  width: 40px;
  height: 40px;
  padding: 9px;
}
.cardio-close svg {
  width: 100%;
  height: 100%;
}
.cardio-dialog .cardio-primary {
  color: #052840;
  background: #45d8e9;
  border-color: #69e6f3;
  font-weight: 700;
}
.cardio-note,
.cardio-dialog li,
.cardio-details p {
  color: #b9d5e6;
  font-size: 13px;
  line-height: 1.55;
}
.cardio-details {
  margin-top: 10px;
}
.cardio-details summary {
  color: #cbe7f5;
  font-weight: 600;
  cursor: pointer;
}
.cardio-details a {
  color: #7cecf5;
}
.cardio-details a + a {
  margin-inline-start: 12px;
}
.cardio-error,
.cardio-callout {
  padding: 10px 12px;
  border-radius: 9px;
  color: #ddecff;
  background: #183b55;
  border: 1px solid #315e7f;
  font-size: 14px;
}
.cardio-error {
  margin-bottom: 12px;
  color: #ffd9d6;
  background: #442c34;
  border-color: #965968;
}
.cardio-error button {
  margin-left: 8px;
}
.cardio-callout p {
  margin: 0 0 8px;
}
.cardio-callout ul,
.cardio-dialog ul {
  padding-left: 20px;
}
.report-items li + li {
  margin-top: 7px;
}
.report-items small,
.cardio-dialog .evidence-link {
  display: block;
  padding: 0;
  color: #90dce8;
  font-size: 12px;
  background: none;
  border: none;
  min-height: 20px;
  text-align: left;
}
.report-items .evidence-link {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.cardio-loading {
  padding: 12px;
  color: #c1d9eb;
}
@media (max-width: 520px) {
  .cardio-dialog {
    border-radius: 13px;
  }
  .risk-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .risk-cards article:last-child {
    grid-column: 1 / -1;
  }
  .cardio-questions {
    grid-template-columns: 1fr;
  }
  .pressure-toolbar {
    align-items: stretch;
  }
}
</style>

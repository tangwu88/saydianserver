// Presentation only. Never use this marker to decide account, price, referral or payment eligibility.
const pages = /^\/pages\/(home|category|search|product|cart|checkout|orders|order-detail|after-sale|profile|member-profile|login|addresses|address-edit|favorites|coupons|points|gift-redemption|help)\/index$/;
const marker = "source=say-ring";
const pendingKey = "say-ring:shop-return";
const lifetime = 15 * 60 * 1000;

export function ringPage(url: URL): string | undefined {
  if (url.pathname !== "/global/saidian-mall/" || url.searchParams.getAll("source").length !== 1 ||
      url.searchParams.get("source") !== "say-ring") return;
  const path = url.hash.slice(1).split("?")[0];
  return !path || path === "/" ? "home" : pages.exec(path)?.[1];
}

export function fromRing(): boolean {
  return typeof location !== "undefined" && Boolean(ringPage(new URL(location.href)));
}

export function ringShopQuery(referral?: string): string {
  const fields = fromRing() ? [marker] : [];
  if (referral) fields.push("ref=" + encodeURIComponent(referral));
  return fields.length ? "?" + fields.join("&") : "";
}

// Provider URLs and signed fields stay untouched. Only a matching same-tab wallet
// return may restore the look. A direct visit always keeps its original appearance.
export function rememberRingPayment(id: string, type: unknown, session: () => string) {
  if (!fromRing() || (type !== "REDIRECT" && type !== "FORM")) return;
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({ id, at: Date.now(), session: session() }));
  } catch { /* Optional appearance, never block checkout. */ }
}

function resumeRingPayment(session: () => string) {
  const url = new URL(location.href);
  if (url.pathname !== "/global/saidian-mall/" || url.search ||
      !/^#\/pages\/order-detail\/index\?id=[a-z0-9_-]+$/i.test(url.hash)) return;
  try {
    const raw = sessionStorage.getItem(pendingKey);
    if (!raw) return;
    sessionStorage.removeItem(pendingKey);
    const entry = JSON.parse(raw);
    const age = Date.now() - entry.at;
    const host = new URL(document.referrer).hostname;
    if (!/(^|\.)(alipay\.com|tenpay\.com|weixin\.qq\.com)$/.test(host) ||
        !Number.isFinite(age) || age < 0 || age >= lifetime ||
        entry.id !== url.hash.split("=")[1] || entry.session !== session()) return;
    url.search = marker;
    history.replaceState(history.state, "", url.href);
  } catch { /* A missing referrer or a stale handoff keeps the public look. */ }
}

export function refreshRingAppearance() {
  if (typeof document === "undefined" || !document.documentElement) return;
  const page = ringPage(new URL(location.href));
  if (page) document.documentElement.dataset.ringShop = page;
  else delete document.documentElement.dataset.ringShop;
}

export function installRingAppearance(session: () => string) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  resumeRingPayment(session);
  refreshRingAppearance();
  for (const event of ["hashchange", "popstate", "pageshow"]) {
    window.addEventListener(event, refreshRingAppearance);
  }
}

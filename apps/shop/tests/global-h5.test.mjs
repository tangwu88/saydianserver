import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";
const nodeRequire = createRequire(import.meta.url);
const vue = nodeRequire("vue"),
  { parse, compileScript, compileTemplate } = nodeRequire("vue/compiler-sfc");

const source = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
function harness({ publicBase, realm = "global", storage = new Map(), url = "https://app.saydian.cn/global/saidian-mall/", request, fetch: fetchOverride, document: documentOverride } = {}) {
  const requests = [],
    toasts = [],
    events = {},
    session = new Map(),
    mounted = [],
    unmounted = [];
  const location = {
    href: url,
    replacedWith: "",
    assign(value) {
      this.href = value;
    },
    replace(value) {
      this.href = new URL(value, this.href).href;
      this.replacedWith = this.href;
    },
  };
  Object.defineProperties(location, {
    pathname: { get: () => new URL(location.href).pathname },
    search: { get: () => new URL(location.href).search },
    hash: { get: () => new URL(location.href).hash },
  });
  const sessionStorage = {
    getItem: (key) => session.get(key) ?? null,
    removeItem: (key) => session.delete(key),
    setItem: (key, value) => session.set(key, String(value)),
  };
  const uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
    request(options) {
      requests.push(options);
      request?.(options);
    },
    reLaunch() {},
    navigateTo() {},
    showToast(options) { toasts.push(options); },
  };
  const context = vm.createContext({
    __env: realm === "global" ? { VITE_APP_REALM: "global", VITE_PUBLIC_BASE: publicBase } : {},
    uni,
    window: {
      localStorage: storage,
      addEventListener(name, fn) {
        events[name] = fn;
      },
    },
    navigator: {
      userAgent: "MicroMessenger",
      locks: { request: (_key, _options, run) => Promise.resolve(run({})) },
    },
    document: documentOverride ?? { addEventListener() {} },
    location,
    history: {
      state: null,
      replaceState(_state, _title, value) {
        location.href = new URL(value, location.href).href;
      },
    },
    sessionStorage,
    URL,
    URLSearchParams,
    TextEncoder,
    Date,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    getCurrentPages: () => [],
    console,
    fetch: fetchOverride,
  });
  const cache = new Map();
  function load(name) {
    const filename = resolve(source, /\.(ts|vue)$/.test(name) ? name : name + ".ts");
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const raw = readFileSync(filename, "utf8");
    const text = (
      filename.endsWith(".vue")
        ? compileScript(parse(raw, { filename }).descriptor, {
            id: "test-auth",
          }).content
        : raw
    )
      .replace(/\/\* #ifdef MP-WEIXIN \*\/[\s\S]*?\/\* #endif \*\//g, "")
      .replaceAll("import.meta.env", "__env");
    const js = ts.transpileModule(text, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const run = vm.runInContext(`(function(require,module,exports){${js}\n})`, context, { filename });
    run(
      (path) => {
        if (path === "vue")
          return {
            ...vue,
            onMounted: (fn) => mounted.push(fn),
            onBeforeUnmount: (fn) => unmounted.push(fn),
          };
        if (path === "libphonenumber-js/max") return nodeRequire(path);
        if (path.endsWith(".vue")) return {};
        if (path.endsWith(".png")) return { default: path };
        if (!path.startsWith(".")) throw new Error("Unexpected dependency: " + path);
        return load(resolve(dirname(filename), path));
      },
      module,
      module.exports,
    );
    return module.exports;
  }
  return {
    load,
    storage,
    sessionStorage,
    session,
    location,
    requests,
    toasts,
    uni,
    events,
    mounted,
    unmount: () => unmounted.forEach((fn) => fn()),
  };
}
const state = "a".repeat(64),
  verifier = "b".repeat(64);
function oauthContext(h, changes = {}) {
  return {
    state,
    verifier,
    consentVersion: "approved-2026-09",
    locale: "en",
    expiresAt: Date.now() + 300000,
    returnTo: "/pages/product/index?id=synthetic-product",
    sessionStamp: h.load("api").mallOAuthSessionStamp(),
    ...changes,
  };
}

test("all clients default to the unified API; legacy paths work and foreign bases fail closed", () => {
  const { resolveMallConfig } = harness().load("realm-config");
  assert.equal(resolveMallConfig({ VITE_APP_REALM: "global" }).apiBase, "/api/saidian-mall/v1");
  assert.equal(resolveMallConfig({}).apiBase, "/api/saidian-mall/v1");
  assert.equal(resolveMallConfig({}, true).apiBase, "https://app.saydian.cn/api/saidian-mall/v1");
  assert.equal(resolveMallConfig({ VITE_API_BASE: "/global/api/saidian-mall/v1", VITE_PUBLIC_BASE: "/global/saidian-mall/" }).apiBase, "/global/api/saidian-mall/v1");
  for (const env of [{ VITE_API_BASE: "https://foreign.invalid/api" }, { VITE_API_BASE: "//app.saydian.cn/api/saidian-mall/v1" }, { VITE_PUBLIC_BASE: "//foreign.invalid/" }]) assert.throws(() => resolveMallConfig(env), /不受信任/);
  assert.equal(resolveMallConfig({ VITE_APP_REALM: "global" }, true).apiBase, "https://app.saydian.cn/api/saidian-mall/v1");
});
test("all customer, checkout, employee, OAuth and lock keys are isolated; domestic keys unchanged", () => {
  const { realmKey } = harness().load("realm-config");
  for (const key of ["saidian-token", "saidian-user", "saidian-refresh-token", "saidian-session-revision", "saidian-session-commit", "saidian-ref", "saidian-post-login-route", "checkout-items", "checkout-draft", "checkout-owner", "checkout-pending", "checkout-address", "checkout-cart-ids", "employee-token", "employee-withdrawal-draft", "saidian-mall:session:v1", "saidian-mall:checkout:v1"]) {
    assert.equal(realmKey(key, "domestic"), key);
    assert.notEqual(realmKey(key, "global"), key);
  }
});
test("global customer shopping and employee promotion pages allow only exact endpoint methods", () => {
  const { globalApiAllowed, globalPageAllowed } = harness().load("realm-config");
  assert.equal(globalApiAllowed("/storefront/products?page=1"), true);
  assert.equal(globalApiAllowed("/auth/wechat/h5/bind-code", "POST"), true);
  for (const path of ["/auth/wechat/mini", "/auth/sms-login", "/payments/wechat/notify", "/payments/wechat/refund-notify", "/payments/alipay/notify", "https://example.invalid"]) assert.equal(globalApiAllowed(path, "POST"), false, path);
  assert.equal(globalApiAllowed("/storefront/coupon-gifts/token/claim", "POST"), true);
  for (const [method, paths] of [
    ["GET", ["/storefront/bootstrap", "/storefront/capabilities?locale=en", "/storefront/markets", "/storefront/products/sku-1", "/storefront/cart", "/storefront/addresses", "/storefront/orders?status=PAID", "/storefront/orders/order-1", "/storefront/orders/order-1/logistics", "/storefront/favorites", "/storefront/coupons", "/storefront/points?page=2", "/payments/payment-1"]],
    ["POST", ["/storefront/cart/items", "/storefront/addresses", "/storefront/orders/preview", "/storefront/orders", "/storefront/orders/order-1/cancel", "/storefront/orders/order-1/receipt", "/storefront/orders/order-1/after-sales", "/storefront/orders/order-1/after-sales/preview", "/storefront/orders/order-1/after-sales/sale-1/return-logistics", "/storefront/favorites/product-1", "/storefront/coupons/coupon-1/claim", "/storefront/reviews", "/payments/create"]],
    ["PATCH", ["/storefront/addresses/address-1"]],
    ["DELETE", ["/storefront/cart/items/item-1", "/storefront/addresses/address-1"]],
  ])
    for (const path of paths) assert.equal(globalApiAllowed(path, method), true, `${method} ${path}`);
  assert.equal(globalApiAllowed("/storefront/coupons/code/claim", "POST"), true);
  assert.equal(globalApiAllowed("/auth/referral", "POST"), true);
  for (const path of ["/storefront/promoter/dashboard?range=30d", "/storefront/promoter/promotion", "/storefront/promoter/coupons", "/storefront/promoter/withdrawals"]) assert.equal(globalApiAllowed(path, "GET"), true, path);
  for (const path of ["/storefront/promoter/coupons/coupon-1/claim", "/storefront/promoter/withdrawals"]) assert.equal(globalApiAllowed(path, "POST"), true, path);
  for (const path of ["/wecom/authorize-url?redirectUri=https%3A%2F%2Fapp.saydian.cn", "/wecom/me/dashboard?range=30d", "/wecom/me/promotion", "/wecom/me/coupons", "/wecom/me/withdrawals"]) assert.equal(globalApiAllowed(path, "GET"), true, path);
  for (const path of ["/wecom/oauth", "/wecom/me/coupons/coupon-1/claim", "/wecom/me/withdrawals"]) assert.equal(globalApiAllowed(path, "POST"), true, path);
  for (const [method, path] of [
    ["GET", "/payments/create"],
    ["GET", "/storefront/orders/preview"],
    ["POST", "/storefront/products/product-1"],
    ["DELETE", "/storefront/orders/order-1"],
    ["PUT", "/storefront/addresses/address-1"],
    ["POST", "/payments/create?channel=wechat_mini"],
    ["GET", "/storefront/orders/../admin"],
    ["GET", "/storefront/orders/%2e%2e"],
    ["GET", "/storefront/products/id#fragment"],
    ["GET", "/storefront/products/id\\admin"],
  ])
    assert.equal(globalApiAllowed(path, method), false, `${method} ${path}`);
  assert.equal(globalApiAllowed("/storefront/coupon-gifts/token", "GET"), true);
  assert.equal(globalPageAllowed("/pages/product/index?id=1"), true);
  for (const page of ["cart", "checkout", "orders", "order-detail", "after-sale", "addresses", "address-edit", "favorites", "coupons", "points"]) assert.equal(globalPageAllowed(`/pages/${page}/index?id=synthetic`), true);
  assert.equal(globalPageAllowed("/pages/employee/index"), true);
  assert.equal(globalPageAllowed("/pages/coupon-gift/index?token=employee-token"), true);
  for (const route of ["//example.invalid", "/pages/login/index#bad"]) assert.equal(globalPageAllowed(route), false);
});
test("global promotion links stay tab-local and are forwarded by login without a redundant referral request", async () => {
  const h = harness({
    url: "https://app.saydian.cn/global/saidian-mall/?ref=TEAM01#/pages/product/index?id=synthetic",
    request(options) { options.success({ statusCode: 200, data: { bound: true } }); },
  });
  const { PURCHASE_REFERRAL_KEY, captureReferral, bindReferral, claimPurchaseReferral, currentPurchaseReferral } = h.load("session");
  captureReferral();
  assert.equal(h.storage.has("saydian-global-mall:saidian-ref"), false);
  assert.equal(JSON.parse(h.sessionStorage.getItem(PURCHASE_REFERRAL_KEY)).code, "TEAM01");
  assert.equal(new URL(h.location.href).searchParams.has("ref"), false);
  h.storage.set("saydian-global-mall:saidian-token", "verified-member-token");
  h.storage.set("saydian-global-mall:saidian-user", { id: "member-1", phoneTestMode: false });
  assert.equal(claimPurchaseReferral("member-1"), "TEAM01");
  await bindReferral();
  assert.equal(h.requests.length, 0);
  const globalLogin = readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8");
  assert.match(globalLogin, /referralCode: currentPurchaseReferral\(\)/);
  assert.equal(currentPurchaseReferral("member-2"), "");
  assert.equal(h.sessionStorage.getItem(PURCHASE_REFERRAL_KEY), null);
});
test("a new no-referral navigation clears an old tab context while checkout recovery keeps it", () => {
  const h = harness({ url: "https://app.saydian.cn/global/saidian-mall/?ref=TEAM01#/pages/product/index?id=synthetic" });
  const session = h.load("session");
  session.captureReferral();
  h.location.href = "https://app.saydian.cn/global/saidian-mall/#/pages/home/index";
  session.captureReferral();
  assert.equal(h.sessionStorage.getItem(session.PURCHASE_REFERRAL_KEY), null);
  session.captureReferral("TEAM02");
  h.storage.set("saydian-global-mall:checkout-draft", { uncertain: true });
  h.location.href = "https://app.saydian.cn/global/saidian-mall/#/pages/checkout/index";
  session.captureReferral();
  assert.equal(session.currentPurchaseReferral(), "TEAM02");
});
test("global navigation accepts Uni home-tab alias without permitting other routes", () => {
  const h = harness(),
    interceptors = {},
    toasts = [];
  h.uni.addInterceptor = (name, value) => {
    interceptors[name] = value;
  };
  h.uni.showToast = (value) => toasts.push(value);
  h.load("global-navigation").installGlobalNavigation();
  const home = { url: "/" };
  assert.equal(interceptors.switchTab.invoke(home), undefined);
  assert.equal(home.url, "/pages/home/index");
  assert.equal(toasts.length, 0);
  for (const action of Object.keys(interceptors)) for (const url of ["/pages/checkout/index", "/pages/cart/index", "/pages/order-detail/index?id=1"]) assert.equal(interceptors[action].invoke({ url }), undefined);
  assert.equal(interceptors.navigateTo.invoke({ url: "/pages/employee/index" }), undefined);
  assert.equal(interceptors.navigateTo.invoke({ url: "/pages/coupon-gift/index?token=gift" }), undefined);
  for (const url of ["//foreign.invalid", "/global/saidian-mall/", "/?redirect=bad"]) {
    assert.equal(interceptors.switchTab.invoke({ url }), false);
  }
});
test("global direct home, customer shopping, and employee promotion hashes survive refresh", () => {
  const home = harness({
    url: "https://app.saydian.cn/global/saidian-mall/#/",
  });
  home.load("global-navigation").normalizeGlobalEntry();
  assert.equal(home.location.hash, "#/");
  for (const route of ["/pages/checkout/index", "/pages/cart/index", "/pages/order-detail/index?id=synthetic"]) {
    const customer = harness({
      url: "https://app.saydian.cn/global/saidian-mall/#" + route,
    });
    customer.load("global-navigation").normalizeGlobalEntry();
    assert.equal(customer.location.hash, "#" + route);
  }
  const employee = harness({
    url: "https://app.saydian.cn/global/saidian-mall/#/pages/employee/index",
  });
  employee.load("global-navigation").normalizeGlobalEntry();
  assert.equal(employee.location.hash, "#/pages/employee/index");
});

test("allowed global shopping requests retain same-realm credentials and propagate temporary-session denial", async () => {
  const h = harness({
    request: (request) =>
      request.success({
        statusCode: 403,
        data: {
          errorKey: "phone_verification_required",
          message: "请先验证手机号",
        },
      }),
  });
  h.storage.set("saidian-token", "domestic-token");
  const api = h.load("api");
  await api.saveMallSession({
    token: "global-temporary-token",
    user: { id: "global-user", phoneVerified: false, phoneTestMode: true },
  });
  await assert.rejects(
    api.api("/storefront/orders", {
      method: "POST",
      auth: true,
      data: { expectedQuote: "synthetic" },
    }),
    (error) => error.status === 403 && error.errorKey === "account_verification_required",
  );
  assert.equal(h.requests.length, 0);
  assert.equal(h.storage.get("saydian-global-mall:saidian-token"), "global-temporary-token");
  await assert.rejects(api.api("/auth/wechat/h5/account", { auth: true }));
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/auth/wechat/h5/account");
  assert.equal(h.storage.get("saydian-global-mall:saidian-token"), "global-temporary-token");
  h.requests.length = 0;
  await api.saveMallSession({
    token: "global-verified-token",
    user: { id: "global-user", phoneVerified: true, phoneTestMode: false },
  });
  await assert.rejects(
    api.api("/storefront/orders", {
      method: "POST",
      auth: true,
      data: { expectedQuote: "synthetic" },
    }),
    (error) => error.status === 403 && error.errorKey === "phone_verification_required",
  );
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/storefront/orders");
  assert.equal(h.requests[0].header.authorization, "Bearer global-verified-token");
  assert.equal(h.storage.get("saidian-token"), "domestic-token");
  await assert.rejects(api.api("/payments/wechat/notify", { method: "POST" }));
  await assert.rejects(api.api("/wecom/oauth", { method: "POST" }));
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].url, "/api/saidian-mall/v1/wecom/oauth");
});
test("identifier contracts still require email/E164 and validate passwords", () => {
  const { validGlobalIdentifier, validNewPassword } = harness().load("global-auth-model");
  assert.equal(validGlobalIdentifier("person@example.invalid"), true);
  assert.equal(validGlobalIdentifier("+14155550123"), true);
  for (const value of ["13812345678", "+0123456789", "not-email", "a@b", "a b@example.com"]) assert.equal(validGlobalIdentifier(value), false);
  assert.equal(validGlobalIdentifier("a@example.com", "sms"), false);
  assert.equal(validGlobalIdentifier("+8613812345678", "email"), false);
  assert.equal(validNewPassword("abcdefgh"), true);
  assert.equal(validNewPassword("短".repeat(25)), false);
  assert.equal(validNewPassword("1234567"), false);
});

test("global phone entry defaults to China, accepts countries and never prefixes full E164 twice", () => {
  const { normalizeGlobalPhone, splitGlobalPhone } = harness().load("global-auth-model");
  assert.equal(normalizeGlobalPhone("13812345678"), "+8613812345678");
  assert.equal(normalizeGlobalPhone("(415) 555-0123", "US"), "+14155550123");
  assert.equal(normalizeGlobalPhone(" +14155550123 ", "CN"), "+14155550123");
  assert.equal(normalizeGlobalPhone("+8613812345678", "US"), "+8613812345678");
  assert.deepEqual(JSON.parse(JSON.stringify(splitGlobalPhone("+442079460018"))), { country: "GB", nationalNumber: "2079460018" });
  for (const [phone, prefix] of [
    ["13812345678", "+0"],
    ["13812345678", "86"],
    ["13812345678", "+1234"],
    ["", "+86"],
    ["123abc", "+86"],
    ["+0123456789", "+86"],
    ["123456789", "+888"],
    ["123456789012345", "+86"],
  ])
    assert.equal(normalizeGlobalPhone(phone, prefix), null);
});
test("OAuth context supports the exact global locales and expires without replay", () => {
  const h = harness(),
    model = h.load("global-auth-model");
  for (const locale of ["en", "zh-Hans", "zh-Hant", "de", "fr", "es", "ja", "ko"]) assert.equal(model.validOAuthContext(oauthContext(h, { locale }), Date.now()), true);
  for (const changes of [{ expiresAt: Date.now() - 1 }, { expiresAt: Infinity }, { expiresAt: Date.now() + 700000 }, { locale: "unknown" }, { verifier: "bad" }, { consentVersion: "" }]) assert.equal(model.validOAuthContext(oauthContext(h, changes), Date.now()), false);
  h.sessionStorage.setItem(model.OAUTH_CONTEXT_KEY, JSON.stringify(oauthContext(h)));
  assert.equal(model.consumeOAuthContext(h.sessionStorage, state).consentVersion, "approved-2026-09");
  assert.throws(() => model.consumeOAuthContext(h.sessionStorage, state), /过期/);
});
test("malformed, expired and mismatched OAuth contexts are consumed even on failure", () => {
  for (const raw of ["{bad", "null", JSON.stringify({ ...oauthContext(harness()), state: "x".repeat(64) })]) {
    const h = harness(),
      model = h.load("global-auth-model");
    h.sessionStorage.setItem(model.OAUTH_CONTEXT_KEY, raw);
    assert.throws(() => model.consumeOAuthContext(h.sessionStorage, state));
    assert.equal(h.sessionStorage.getItem(model.OAUTH_CONTEXT_KEY), null);
  }
});
test("callback URL is scrubbed before any request and delivered only once in memory", () => {
  const h = harness({
    url: `https://app.saydian.cn/global/saidian-mall/oauth/callback?code=synthetic-code&state=${state}`,
  });
  const model = h.load("global-auth-model"),
    bridge = h.load("global-oauth");
  h.sessionStorage.setItem(model.OAUTH_CONTEXT_KEY, JSON.stringify(oauthContext(h)));
  assert.equal(bridge.bridgeGlobalOAuth(), true);
  assert.equal(h.location.href, "https://app.saydian.cn/saidian-mall/#/pages/login/index");
  assert.equal(h.requests.length, 0);
  assert.equal(h.session.size, 0);
  assert.equal(bridge.takeGlobalOAuthCallback().code, "synthetic-code");
  assert.equal(bridge.takeGlobalOAuthCallback(), null);
  assert.equal(bridge.bridgeGlobalOAuth(), false);
});
test("only a matching Say Ring session resumes its appearance after login or cancellation", () => {
  for (const [query, ring, switched, keep, success] of [
    ["code=synthetic", true, false, true, true],
    ["error=access_denied", true, false, true, false],
    ["code=synthetic", undefined, false, false, true],
    ["code=synthetic", true, true, false, false],
    ["code=synthetic", "true", false, false, false],
  ]) {
    const publicBase = "/global/saidian-mall/";
    const h = harness({ publicBase, url: `https://app.saydian.cn${publicBase}oauth/callback?${query}&state=${state}` });
    const model = h.load("global-auth-model");
    h.sessionStorage.setItem(model.OAUTH_CONTEXT_KEY, JSON.stringify(oauthContext(h, { sayRing: ring })));
    if (switched) h.storage.set("saydian-global-mall:saidian-session-revision", "different");
    const bridge = h.load("global-oauth");
    assert.equal(bridge.bridgeGlobalOAuth(), true);
    assert.equal(h.location.href, "https://app.saydian.cn" + publicBase + (keep ? "?source=say-ring" : "") + "#/pages/login/index");
    assert.equal(Boolean(bridge.takeGlobalOAuthCallback().code), success);
    assert.equal(bridge.takeGlobalOAuthCallback(), null);
    assert.equal(h.session.size, 0);
  }
});
test("cancelled, foreign-path and account-switched callbacks never retain code or URL", () => {
  for (const { path, query, switched } of [
    {
      path: "/global/saidian-mall/oauth/callback",
      query: `error=access_denied&state=${state}`,
    },
    { path: "/saidian-mall/", query: `code=synthetic&state=${state}` },
    {
      path: "/global/saidian-mall/oauth/callback",
      query: `code=synthetic&state=${state}`,
      switched: true,
    },
  ]) {
    const h = harness({ url: `https://app.saydian.cn${path}?${query}` }),
      model = h.load("global-auth-model");
    h.sessionStorage.setItem(model.OAUTH_CONTEXT_KEY, JSON.stringify(oauthContext(h)));
    if (switched) h.storage.set("saydian-global-mall:saidian-session-revision", "new-revision");
    const bridge = h.load("global-oauth");
    bridge.bridgeGlobalOAuth();
    const result = bridge.takeGlobalOAuthCallback();
    assert.ok(result.error);
    assert.equal(result.code, undefined);
    assert.equal(new URL(h.location.href).search, "");
    assert.equal(h.session.size, 0);
  }
});
test("OAuth persistent stamp survives page reload and changes after real identity change", async () => {
  const h = harness(),
    api = h.load("api");
  await api.saveMallSession({
    token: "synthetic-global-token",
    refreshToken: "synthetic-refresh",
    user: { id: "synthetic-user" },
  });
  const persisted = api.mallOAuthSessionStamp();
  const reloaded = harness({ storage: h.storage });
  assert.equal(reloaded.load("api").mallOAuthSessionStamp(), persisted);
  await reloaded.load("api").clearMallSession();
  assert.notEqual(reloaded.load("api").mallOAuthSessionStamp(), persisted);
});
test("account switch clears only international drafts and preserves domestic identity/data", async () => {
  const h = harness(),
    api = h.load("api");
  h.storage.set("saidian-token", "domestic-token");
  h.storage.set("checkout-draft", { owner: "domestic" });
  await api.saveMallSession({
    token: "global-a",
    refreshToken: "r-a",
    user: { id: "A" },
  });
  h.storage.set("saydian-global-mall:checkout-draft", { owner: "A" });
  await api.saveMallSession({
    token: "global-b",
    refreshToken: "r-b",
    user: { id: "B" },
  });
  assert.equal(h.storage.has("saydian-global-mall:checkout-draft"), false);
  assert.equal(h.storage.get("saidian-token"), "domestic-token");
  assert.equal(h.storage.get("checkout-draft").owner, "domestic");
});
test("global client refuses disabled routes without network and targets its own API", async () => {
  const h = harness({
    request: (options) => options.success({ statusCode: 200, data: { realm: "global" } }),
  });
  await assert.rejects(h.load("api").api("/auth/sms-login", { method: "POST" }), /暂未开放/);
  assert.equal(h.requests.length, 0);
  await h.load("api").api("/storefront/coupon-gifts/token", { method: "GET" });
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/storefront/coupon-gifts/token");
  h.requests.length = 0;
  await h.load("api").api("/wecom/oauth", { method: "POST" });
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/wecom/oauth");
  h.requests.length = 0;
  await h.load("api").api("/storefront/capabilities?locale=en");
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/storefront/capabilities?locale=en");
});
test("global logout revokes server session; network failure reports local-only logout", async () => {
  for (const success of [true, false]) {
    const h = harness({
        request: (options) =>
          success
            ? options.success({
                statusCode: 201,
                data: { code: 200, data: { loggedOut: true } },
              })
            : options.fail({}),
      }),
      api = h.load("api");
    await api.saveMallSession({
      token: "synthetic-token",
      refreshToken: "synthetic-refresh",
      user: { id: "A" },
    });
    assert.equal(await api.logoutGlobalMall(), success ? "revoked" : "local");
    assert.equal(h.requests[0].url, "/global/api/saydian-app/v2/auth/logout");
    assert.equal(h.storage.has("saydian-global-mall:saidian-token"), false);
  }
});
test("late logout response never removes a newly switched account", async () => {
  const h = harness(),
    api = h.load("api");
  await api.saveMallSession({
    token: "a",
    refreshToken: "ra",
    user: { id: "A" },
  });
  const pending = api.logoutGlobalMall();
  await api.saveMallSession({
    token: "b",
    refreshToken: "rb",
    user: { id: "B" },
  });
  h.requests[0].success({
    statusCode: 201,
    data: { code: 200, data: { loggedOut: true } },
  });
  assert.equal(await pending, "changed");
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").id, "B");
});
test("legal references can only target published-version global legal endpoints", () => {
  const { globalLegalPath } = harness().load("global-auth-model");
  assert.equal(globalLegalPath("/api/saydian-app/v2/content/legal/user_agreement?version=approved&locale=en"), "/global/api/saydian-app/v2/content/legal/user_agreement?version=approved&locale=en");
  for (const value of ["https://foreign.invalid/?code=x", "/api/saidian-mall/v1/storefront/bootstrap", "/api/saydian-app/v2/content/legal/user_agreement", "/api/saydian-app/v2/content/legal/privacy_policy?locale=en", "/api/saydian-app/v2/content/legal/user_agreement?version=v&locale=en#code=x"]) assert.throws(() => globalLegalPath(value));
});
test("global login source never uses domestic consent; authorize carries the consent snapshot", () => {
  const text = readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8");
  assert.equal(text.includes("commerce-legal-v1"), false);
  assert.match(text, /codeChallenge:\s*challengeHash,[\s\S]*consentVersion:\s*agreed\.version,[\s\S]*locale:\s*agreed\.locale/);
  assert.match(text, /context.consentVersion !== consent.value.version/);
  assert.match(text, /if \(busy.value \|\| loading.value\) return/);
  assert.match(readFileSync(resolve(source, "../index.html"), "utf8"), /name="referrer" content="no-referrer"/);
});
test("login actions stay clickable so validation and provider errors remain reachable", () => {
  const domestic = readFileSync(resolve(source, "pages/login/index.vue"), "utf8"),
    global = readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8");
  assert.match(domestic, /class="outline-btn" :disabled="!!countdown \|\| busy" @click="sendCode"/);
  assert.match(domestic, /class="primary-btn" :loading="busy" :disabled="busy" @click="login"/);
  assert.match(global, /class="text-button code-button" :disabled="busy \|\| loading \|\| !verificationEnabled \|\| countdown > 0" @click="sendCode"/);
  assert.doesNotMatch(global, /v-if="!bindTicket \|\| !temporaryPhoneCode"/);
  assert.match(global, /class="primary-btn submit" :disabled="busy \|\| loading" :loading="busy" @click="login"/);
  assert.doesNotMatch(global, /const primaryEnabled/);
});

async function settle(check) {
  for (let i = 0; i < 30; i++) {
    if (check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail("component did not settle");
}
function phoneLoginHarness(t, options = {}) {
  let bindAttempts = 0;
  const mode = options.mode || "test";
  const h = harness({
    url: options.url || `https://app.saydian.cn/global/saidian-mall/oauth/callback?code=synthetic-code&state=${state}`,
    fetch: options.fetch,
    request: (request) => {
      const ok = (data) => request.success({ statusCode: 200, data });
      if (request.url.includes("/storefront/capabilities"))
        return ok({
          realm: "global",
          consentVersion: "approved-2026-09",
          legal: Object.fromEntries(
            ["userAgreement", "privacyPolicy"].map((key, index) => [
              key,
              {
                path: `/api/saydian-app/v2/content/legal/${index ? "privacy_policy" : "user_agreement"}?version=approved-2026-09&locale=en`,
                version: "approved-2026-09",
                locale: "en",
              },
            ]),
          ),
          login: {
            password: { enabled: true },
            sms: { enabled: true },
            email: { enabled: true },
            defaultChannel: "sms",
            wechatH5: { enabled: true },
            wechatBinding: {
              phoneBindingAvailable: options.available !== false,
              phoneCodeMode: mode,
            },
          },
        });
      if (request.url.includes("/content/legal/"))
        return ok({
          code: 200,
          data: {
            version: options.legalVersion || "approved-2026-09",
            locale: "en",
            contentHtml: "<p>Synthetic reviewed terms</p>",
          },
        });
      if (request.url.endsWith("/auth/wechat/h5/login"))
        return ok({
          requiresPhoneBinding: true,
          bindTicket: "synthetic-ticket",
          expiresIn: 300,
          returnTo: "/pages/profile/index",
        });
      if (request.url.endsWith("/auth/wechat/h5/phone-code")) {
        if (options.phoneCode) return options.phoneCode(request);
        return ok({
          challengeId: "synthetic-phone-challenge",
          expiresIn: 300,
          retryAfter: 60,
          maskedIdentifier: "+86***5678",
          mode,
          sent: mode === "sms",
          verificationRequired: mode === "sms",
        });
      }
      if (request.url.endsWith("/auth/wechat/h5/bind-phone")) {
        bindAttempts++;
        return ok({
          token: "synthetic-phone-token",
          refreshToken: "synthetic-phone-refresh",
          user: {
            id: "synthetic-member",
            memberNo: "12345",
            phoneMasked: "+86***5678",
            phoneVerified: mode === "sms",
            phoneVerificationStatus: mode === "sms" ? "verified" : "pending",
          },
        });
      }
      if (request.url.endsWith("/auth/code/request"))
        return ok({
          challengeId: "synthetic-login-challenge",
          expiresIn: 300,
          retryAfter: 60,
          maskedIdentifier: request.data.channel === "email" ? "m***@example.invalid" : "+86***5678",
        });
      if (request.url.endsWith("/auth/code/login"))
        return ok({
          token: "synthetic-code-token",
          refreshToken: "synthetic-refresh",
          user: { id: "existing-member", memberNo: "54321" },
        });
      throw new Error("Unexpected request " + request.url);
    },
  });
  h.sessionStorage.setItem(h.load("global-auth-model").OAUTH_CONTEXT_KEY, JSON.stringify(oauthContext(h)));
  h.load("global-oauth").bridgeGlobalOAuth();
  const component = h.load("components/GlobalLogin.vue").default;
  const ui = component.setup({}, { expose() {} });
  h.mounted.forEach((fn) => fn());
  t.after(h.unmount);
  return { ...h, ui };
}
function codeLoginHarness(t, options = {}) {
  const h = harness({
    url: options.url,
    fetch: options.fetch,
    request: (request) => {
      const raw = (data) => request.success({ statusCode: 200, data });
      const envelope = (data, statusCode = 200) =>
        request.success({
          statusCode,
          data: {
            code: 200,
            message: "OK",
            data,
            timestamp: 1,
            requestId: "synthetic",
          },
        });
      if (request.url.includes("/storefront/capabilities"))
        return raw({
          realm: "global",
          consentVersion: "approved-2026-09",
          legal: Object.fromEntries(
            ["userAgreement", "privacyPolicy"].map((key, index) => [
              key,
              {
                path: `/api/saydian-app/v2/content/legal/${index ? "privacy_policy" : "user_agreement"}?version=approved-2026-09&locale=en`,
                version: "approved-2026-09",
                locale: "en",
              },
            ]),
          ),
          login: {
            password: { enabled: true },
            sms: { enabled: true },
            email: { enabled: true },
            defaultChannel: "sms",
            wechatH5: { enabled: true },
            wechatBinding: {
              phoneBindingAvailable: true,
              phoneCodeMode: "test",
            },
          },
        });
      if (request.url.includes("/content/legal/"))
        return raw({
          code: 200,
          data: {
            version: "approved-2026-09",
            locale: "en",
            contentHtml: "<p>Synthetic reviewed terms</p>",
          },
        });
      if (request.url.endsWith("/auth/code/request"))
        return raw({ challengeId: "synthetic-login-challenge", expiresIn: 300, retryAfter: 60, maskedIdentifier: request.data.channel === "email" ? "n***@example.com" : "+86***5678" });
      if (request.url.endsWith("/auth/code/login"))
        return raw({ token: "synthetic-login-token", refreshToken: "synthetic-login-refresh", user: { id: "synthetic-login-member", memberNo: "10008" } });
      throw new Error("Unexpected request " + request.url);
    },
  });
  const component = h.load("components/GlobalLogin.vue").default;
  const ui = component.setup({}, { expose() {} });
  h.mounted.forEach((fn) => fn());
  t.after(h.unmount);
  return { ...h, ui };
}
const partnerFetch = async () => ({ ok: true, json: async () => ({ data: { partnerCode: "partner-invite", name: "合成合作伙伴", notice: "仅本地测试" } }) });
for (const channel of ["sms", "email"]) test(`partner invitation ${channel} registration reaches profile instead of a stale shopping route`, async t => {
  const h = codeLoginHarness(t, { url: "https://app.saydian.cn/global/saidian-mall/?partner=partner-invite#/pages/login/index", fetch: partnerFetch });
  await settle(() => !h.ui.loading.value);
  const routes = [];
  h.uni.reLaunch = route => routes.push(route.url);
  h.storage.set("saydian-global-mall:saidian-post-login-route", "/pages/checkout/index");
  h.ui.changeContact(channel);
  h.ui.identifier.value = channel === "sms" ? "13812345678" : "synthetic@example.com";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.accepted.value = true;
  await h.ui.login();
  assert.equal(h.requests.find(item => item.url.endsWith("/auth/code/login")).data.partnerCode, "partner-invite");
  assert.deepEqual(routes, ["/pages/profile/index"]);
  assert.equal(h.storage.has("saydian-global-mall:saidian-post-login-route"), false);
  assert.equal(h.load("partner-referral").currentPartnerReferral(), null);
});
test("WeChat invitation phone binding reaches profile instead of the old OAuth return page", async t => {
  const h = phoneLoginHarness(t, { mode: "sms", url: `https://app.saydian.cn/global/saidian-mall/oauth/callback?partner=partner-invite&code=synthetic-code&state=${state}`, fetch: partnerFetch });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.accepted.value = true;
  await h.ui.login();
  assert.equal(new URL(h.location.replacedWith).hash, "#/pages/profile/index");
});
test("ordinary login still returns to its explicit shopping destination", async t => {
  const h = codeLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  const routes = [];
  h.uni.reLaunch = route => routes.push(route.url);
  h.storage.set("saydian-global-mall:saidian-post-login-route", "/pages/checkout/index");
  h.ui.identifier.value = "13812345678";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.accepted.value = true;
  await h.ui.login();
  assert.deepEqual(routes, ["/pages/checkout/index"]);
});
test("login defaults to phone OTP and contains no registration or password flow", async (t) => {
  const h = codeLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  assert.equal(h.ui.contactMode.value, "sms");
  assert.equal(h.ui.phoneCountry.value, "CN");
  h.ui.identifier.value = "13812345678";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.accepted.value = true;
  await h.ui.login();
  const requested = h.requests.find((item) => item.url.endsWith("/auth/code/request"));
  const loggedIn = h.requests.find((item) => item.url.endsWith("/auth/code/login"));
  assert.equal(JSON.stringify(requested.data), JSON.stringify({ channel: "sms", identifier: "+8613812345678", locale: "en" }));
  assert.equal(loggedIn.data.challengeId, "synthetic-login-challenge");
  assert.equal(loggedIn.data.code, "123456");
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").memberNo, "10008");
  assert.doesNotMatch(readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8"), /注册会员|account-password|忘记密码/);
});
test("email login requests and consumes a guarded OTP challenge", async (t) => {
  const h = codeLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  h.ui.changeContact("email");
  h.ui.identifier.value = "new.member@example.com";
  await h.ui.sendCode();
  h.ui.code.value = "654321";
  h.ui.accepted.value = true;
  await h.ui.login();
  const requested = h.requests.find((item) => item.url.endsWith("/auth/code/request"));
  const loggedIn = h.requests.find((item) => item.url.endsWith("/auth/code/login"));
  assert.equal(JSON.stringify(requested.data), JSON.stringify({ channel: "email", identifier: "new.member@example.com", locale: "en" }));
  assert.equal(loggedIn.data.challengeId, "synthetic-login-challenge");
  assert.equal(loggedIn.data.identifier, "new.member@example.com");
});
test("phone step uses real server challenge; temporary mode never claims SMS sent or verification", async (t) => {
  const h = phoneLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  assert.equal(h.ui.bindTicket.value, "synthetic-ticket");
  h.ui.identifier.value = "+8613812345678";
  await h.ui.sendCode();
  assert.equal(h.ui.codeNote.value, "请填写6位验证码");
  assert.equal(h.ui.challenge.value.id, "synthetic-phone-challenge");
  h.ui.code.value = "123456";
  await h.ui.login();
  const binding = h.requests.find((request) => request.url.endsWith("/bind-phone"));
  assert.equal(binding.data.challengeId, "synthetic-phone-challenge");
  assert.equal("password" in binding.data, false);
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").phoneVerified, false);
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").phoneVerificationStatus, "pending");
});

test("temporary phone registration directly accepts six digits with the default +86 and one guarded challenge", async (t) => {
  const h = phoneLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  assert.equal(h.ui.phoneCountry.value, "CN");
  assert.equal(h.ui.temporaryPhoneCode.value, true);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "000000";
  await h.ui.login();
  const codeCalls = h.requests.filter((request) => request.url.endsWith("/phone-code"));
  const bindCalls = h.requests.filter((request) => request.url.endsWith("/bind-phone"));
  assert.equal(codeCalls.length, 1);
  assert.equal(codeCalls[0].data.identifier, "+8613812345678");
  assert.equal(codeCalls[0].data.expectedMode, "test");
  assert.equal(bindCalls.length, 1);
  assert.equal(bindCalls[0].data.code, "000000");
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").phoneVerificationStatus, "pending");
  assert.doesNotMatch(h.ui.codeNote.value, /已发送/);
});

test("OAuth phone binding finishes with a clean full-page storefront navigation for WeChat JSAPI", async (t) => {
  const h = phoneLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "123456";
  await h.ui.login();
  assert.equal(h.location.replacedWith, "https://app.saydian.cn/saidian-mall/#/pages/profile/index");
  assert.equal(new URL(h.location.href).pathname, "/saidian-mall/");
  assert.equal(new URL(h.location.href).search, "");
});

test("phone OTP login uses +86 local input and preserves pasted full international numbers", async (t) => {
  for (const [identifier, expected] of [
    ["13812345678", "+8613812345678"],
    ["+14155550123", "+14155550123"],
  ]) {
    const h = phoneLoginHarness(t);
    await settle(() => !h.ui.loading.value);
    h.ui.cancelBinding();
    h.ui.changeContact("sms");
    h.ui.identifier.value = identifier;
    await h.ui.sendCode();
    h.ui.code.value = "123456";
    h.ui.accepted.value = true;
    await h.ui.login();
    assert.equal(h.requests.find((request) => request.url.endsWith("/auth/code/request")).data.identifier, expected);
    assert.equal(h.requests.find((request) => request.url.endsWith("/auth/code/login")).data.identifier, expected);
  }
});

test("direct temporary confirmation is single-flight and rejects incomplete codes before requesting anything", async (t) => {
  let pending;
  const h = phoneLoginHarness(t, {
    phoneCode: (request) => {
      pending = request;
    },
  });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "12345";
  await h.ui.login();
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/phone-code")),
    false,
  );
  h.ui.code.value = "654321";
  const first = h.ui.login();
  const second = h.ui.login();
  assert.equal(h.requests.filter((request) => request.url.endsWith("/phone-code")).length, 1);
  pending.success({
    statusCode: 200,
    data: {
      challengeId: "direct-test-challenge",
      expiresIn: 300,
      retryAfter: 60,
      mode: "test",
      sent: false,
      verificationRequired: false,
    },
  });
  await Promise.all([first, second]);
  assert.equal(h.requests.filter((request) => request.url.endsWith("/bind-phone")).length, 1);
});

test("real SMS confirmation never auto-sends and requires an explicitly requested challenge", async (t) => {
  const h = phoneLoginHarness(t, { mode: "sms" });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "123456";
  await h.ui.login();
  assert.equal(
    h.requests.some((request) => /\/(phone-code|bind-phone)$/.test(request.url)),
    false,
  );
  assert.equal(h.ui.error.value, "请先获取当前手机号的验证码。");
  await h.ui.sendCode();
  await h.ui.login();
  const request = h.requests.find((request) => request.url.endsWith("/phone-code"));
  assert.equal("expectedMode" in request.data, false);
  assert.equal(h.requests.filter((request) => request.url.endsWith("/bind-phone")).length, 1);
});

test("automatic challenge failure never falls back to sending real SMS", async (t) => {
  const h = phoneLoginHarness(t, {
    phoneCode: (request) =>
      request.success({
        statusCode: 503,
        data: {
          errorKey: "phone_test_unavailable",
          message: "internal mode changed",
        },
      }),
  });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "123456";
  await h.ui.login();
  const calls = h.requests.filter((request) => request.url.endsWith("/phone-code"));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.expectedMode, "test");
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/bind-phone")),
    false,
  );
  assert.equal(h.ui.error.value, "验证码暂时无法使用，请稍后重试。");
  assert.equal(h.ui.challenge.value, null);
});

test("automatic challenge rejects a real-SMS response even if stale capabilities said temporary mode", async (t) => {
  const h = phoneLoginHarness(t, {
    phoneCode: (request) =>
      request.success({
        statusCode: 200,
        data: {
          challengeId: "wrong-mode",
          expiresIn: 300,
          retryAfter: 60,
          mode: "sms",
          sent: true,
          verificationRequired: true,
        },
      }),
  });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "13812345678";
  h.ui.code.value = "123456";
  await h.ui.login();
  assert.equal(h.ui.challenge.value, null);
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/bind-phone")),
    false,
  );
});
test("real SMS step only says sent when server confirms sent SMS", async (t) => {
  const h = phoneLoginHarness(t, { mode: "sms" });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "+8613812345678";
  await h.ui.sendCode();
  assert.match(h.ui.codeNote.value, /已发送至/);
});
test("existing phone binding uses the delivered OTP without requesting an account password", async (t) => {
  const h = phoneLoginHarness(t, { mode: "sms" });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "+8613812345678";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  await h.ui.login();
  const calls = h.requests.filter((request) => request.url.endsWith("/bind-phone"));
  assert.equal(calls.length, 1);
  assert.equal("password" in calls[0].data, false);
});
test("disabled code capability cannot send or fabricate a challenge", async (t) => {
  const h = phoneLoginHarness(t, { available: false, mode: "unavailable" });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "+8613812345678";
  await h.ui.sendCode();
  assert.equal(h.ui.bindingEnabled.value, false);
  assert.equal(h.ui.challenge.value, null);
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/phone-code")),
    false,
  );
});
test("duplicate code clicks are fenced; changed contact clears challenge without resetting cooldown", async (t) => {
  let pending;
  const h = phoneLoginHarness(t, {
    phoneCode: (request) => {
      pending = request;
    },
  });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "+8613812345678";
  const first = h.ui.sendCode();
  const second = h.ui.sendCode();
  assert.equal(h.requests.filter((request) => request.url.endsWith("/phone-code")).length, 1);
  pending.success({
    statusCode: 200,
    data: {
      challengeId: "real-test-challenge",
      expiresIn: 300,
      retryAfter: 60,
      mode: "test",
      sent: false,
      verificationRequired: false,
    },
  });
  await Promise.all([first, second]);
  h.ui.identifier.value = "+14155550123";
  h.ui.resetChallenge();
  assert.equal(h.ui.challenge.value, null);
  assert.ok(h.ui.countdown.value > 0);
  h.ui.code.value = "123456";
  await h.ui.login();
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/bind-phone")),
    false,
  );
});

test("changing phone country clears the previous challenge and code", async (t) => {
  const h = phoneLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  h.ui.phoneCountry.value = "US";
  h.ui.identifier.value = "4155550123";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.phoneCountry.value = "GB";
  h.ui.resetChallenge();
  assert.equal(h.ui.challenge.value, null);
  assert.equal(h.ui.code.value, "");
  h.ui.identifier.value = "020 7946 0018";
  h.ui.code.value = "123456";
  await h.ui.login();
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/bind-phone")),
    false,
  );
  h.ui.countdown.value = 0;
  await h.ui.login();
  assert.equal(h.requests.filter((request) => request.url.endsWith("/phone-code"))[1].data.identifier, "+442079460018");
  const template = readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8");
  assert.match(template, /CountryCallingCodePicker[^>]*@update:model-value="resetChallenge"/);
});
test("mismatched code response metadata never becomes an accepted challenge", async (t) => {
  const h = phoneLoginHarness(t, {
    phoneCode: (request) =>
      request.success({
        statusCode: 200,
        data: {
          challengeId: "bad",
          expiresIn: 300,
          retryAfter: 60,
          mode: "test",
          sent: true,
          verificationRequired: false,
        },
      }),
  });
  await settle(() => !h.ui.loading.value);
  h.ui.identifier.value = "+8613812345678";
  await h.ui.sendCode();
  assert.equal(h.ui.challenge.value, null);
  assert.equal(h.ui.codeNote.value, "");
});
test("changed legal document version blocks OAuth exchange", async (t) => {
  const h = phoneLoginHarness(t, { legalVersion: "different-version" });
  await settle(() => !h.ui.loading.value);
  assert.equal(h.ui.legalReady.value, false);
  assert.equal(
    h.requests.some((request) => request.url.endsWith("/auth/wechat/h5/login")),
    false,
  );
});
test("ordinary email OTP login remains available after cancelling phone step", async (t) => {
  const h = phoneLoginHarness(t);
  await settle(() => !h.ui.loading.value);
  h.ui.cancelBinding();
  h.ui.changeContact("email");
  h.ui.identifier.value = "member@example.invalid";
  await h.ui.sendCode();
  h.ui.code.value = "123456";
  h.ui.accepted.value = true;
  await h.ui.login();
  assert.equal(h.storage.get("saydian-global-mall:saidian-user").id, "existing-member");
});
test("friendly errors never disclose raw provider reason or internal account details", () => {
  const { authErrorMessage, authUiError } = harness().load("friendly-auth");
  assert.equal(
    authErrorMessage({
      status: 503,
      message: "GLOBAL_TEST_FLAG appSecret=private",
    }),
    "服务暂时不可用，请稍后再试。",
  );
  assert.equal(
    authErrorMessage({
      errorKey: "phone_password_required",
      message: "database User exists",
    }),
    "请输入该手机号原账号的密码。",
  );
  assert.equal(authErrorMessage(authUiError("请检查国家区号和手机号。")), "请检查国家区号和手机号。");
  assert.equal(authErrorMessage(new Error("private diagnostic")), "暂时无法完成，请稍后重试。");
});
test("low-level request failures use a customer-readable toast", () => {
  const h = harness(), { toast } = h.load("api");toast(new Error("request:fail abort"));toast({ errMsg: "request:fail timeout" });
  assert.equal(h.toasts.length, 2);
  assert.equal(h.toasts.at(-1).title, "网络连接失败，请检查网络后重试。");
});
test("Alipay browser form reports a redirect so callers do not query during page unload", async () => {
  const submitted = [], body = { appendChild(node) { this.node = node; } };
  const document = { addEventListener() {}, body, createElement(tag) {
    if (tag === "input") return { type: "", name: "", value: "" };
    return { method: "", action: "", children: [], appendChild(node) { this.children.push(node); }, submit() { submitted.push(this); } };
  } };
  const { invokePayment } = harness({ document }).load("payments");
  const result = await invokePayment({ type: "FORM", url: "https://openapi.alipay.com/gateway.do", fields: { app_id: "synthetic", sign: "not-a-secret" } });
  assert.equal(result.pending, true);assert.equal(result.redirected, true);
  assert.equal(submitted.length, 1);assert.equal(submitted[0].method, "POST");
  assert.equal(new URL(submitted[0].action).searchParams.get("app_id"), "synthetic");
  assert.equal(new URL(submitted[0].action).searchParams.get("sign"), "not-a-secret");
});

test("Alipay H5 form declares UTF-8 before body decoding and preserves signed Chinese payment data", async () => {
  for (const realm of ["domestic", "global"]) {
    for (const gateway of ["openapi.alipay.com", "openapi.alipaydev.com", "openapi-sandbox.dl.alipaydev.com"]) {
      const submitted = [];
      const document = { addEventListener() {}, body: { appendChild() {} }, createElement(tag) {
        if (tag === "input") return {};
        return { children: [], appendChild(node) { this.children.push(node); }, submit() { submitted.push(this); } };
      } };
      const fields = {
        app_id: "synthetic", method: "alipay.trade.wap.pay", charset: "utf-8", sign_type: "RSA2",
        sign: "synthetic+signature/with=padding", timestamp: "2026-10-08 13:39:00", version: "1.0",
        notify_url: "https://app.saydian.cn/callback?source=alipay&realm=" + realm,
        return_url: "https://app.saydian.cn/orders?title=" + encodeURIComponent("赛电订单"),
        biz_content: JSON.stringify({ subject: '赛电商城订单 SD-W9 Pro & "智能手表"', total_amount: "1398.00", out_trade_no: "synthetic-order" }),
      };
      const original = structuredClone(fields);
      const { invokePayment } = harness({ realm, document }).load("payments");
      await invokePayment({ type: "FORM", url: `https://${gateway}/gateway.do?charset=GBK`, fields });
      assert.equal(submitted.length, 1);
      const form = submitted[0], query = new URL(form.action).searchParams;
      assert.equal(form.acceptCharset, "UTF-8");
      assert.deepEqual(query.getAll("charset"), ["utf-8"]);
      assert.equal(query.has("biz_content"), false);
      const body = new URLSearchParams(form.children.map(input => [input.name, input.value]));
      assert.equal(body.has("charset"), false);
      // Model a browser's single form encoding and gateway's UTF-8 decoding.
      assert.equal(new URLSearchParams(body.toString()).get("biz_content"), fields.biz_content);
      assert.deepEqual(Object.fromEntries([...query, ...body]), original);
      assert.deepEqual(fields, original);
    }
  }
});

test("Alipay form rejects untrusted gateways before appending or submitting a payment form", async () => {
  const document = { addEventListener() {}, body: { appendChild() { assert.fail("untrusted form appended"); } },
    createElement() { assert.fail("untrusted form created"); } };
  const { invokePayment } = harness({ document }).load("payments");
  await assert.rejects(invokePayment({ type: "FORM", url: "https://openapi.alipay.com.attacker.invalid/gateway.do", fields: { charset: "utf-8" } }), /支付跳转地址不受信任/);
});
test("account refresh updates safe verification status without touching domestic storage", async () => {
  const h = harness({
      request: (request) =>
        request.success({
          statusCode: 200,
          data: {
            id: "A",
            memberNo: "123",
            phoneMasked: "+86***1234",
            phoneVerified: false,
            phoneVerificationStatus: "pending",
          },
        }),
    }),
    api = h.load("api");
  h.storage.set("saidian-user", { id: "domestic" });
  await api.saveMallSession({ token: "A-token", user: { id: "A" } });
  const result = await api.refreshGlobalMallAccount();
  assert.equal(result.phoneVerified, false);
  assert.equal(h.storage.get("saidian-user").id, "domestic");
  assert.equal(h.requests[0].url, "/api/saidian-mall/v1/auth/wechat/h5/account");
});
test("login/account/help visible UI removes edition notices and uses App brand/theme", () => {
  for (const file of ["GlobalLogin.vue", "GlobalAccount.vue", "GlobalHelp.vue", "DesktopHeader.vue"]) {
    const text = readFileSync(resolve(source, "components", file), "utf8");
    assert.equal(/国际版|国内版|隔离|raw reason/.test(text), false, file);
  }
  const loginSource = readFileSync(resolve(source, "components/GlobalLogin.vue"), "utf8");
  assert.equal(/注册会员|@click="startRegistration"|account-password/.test(loginSource), false);
  assert.match(loginSource, /contactMode = ref<"email" \| "sms">\("sms"\)/);
  assert.match(readFileSync(resolve(source, "global-ui.scss"), "utf8"), /#245d47/);
  assert.match(readFileSync(resolve(source, "components/GlobalAccount.vue"), "utf8"), /phoneVerified === false[\s\S]*?待验证/);
});

function renderedComponent(h, name, initialProps = {}) {
  const filename = resolve(source, `components/${name}.vue`),
    descriptor = parse(readFileSync(filename, "utf8"), { filename }).descriptor;
  const script = compileScript(descriptor, { id: "shopping-entry-test" });
  const template = compileTemplate({
    source: descriptor.template.content,
    filename,
    id: "shopping-entry-test",
    compilerOptions: {
      bindingMetadata: script.bindings,
      isCustomElement: (tag) => tag === tag.toLowerCase(),
    },
  });
  assert.deepEqual(template.errors, []);
  const module = { exports: {} },
    output = ts.transpileModule(template.code, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
  vm.runInNewContext(output, {
    module,
    exports: module.exports,
    require: (name) => {
      assert.equal(name, "vue");
      return vue;
    },
  });
  const props = vue.reactive(initialProps),
    state = h.load(`components/${name}.vue`).default.setup(props, { expose() {}, emit() {} });
  const ui = vue.proxyRefs({
    ...state,
    DesktopHeader: { render: () => null },
    BrandIdentity: { render: () => null },
  });
  return {
    props,
    tree: () => module.exports.render({ $emit() {} }, [], props, ui, {}, {}),
  };
}
function renderNodes(node) {
  return node && typeof node === "object" ? [node, ...(Array.isArray(node.children) ? node.children.flatMap(renderNodes) : [])] : [];
}
function renderedText(node) {
  return typeof node?.children === "string" ? node.children : Array.isArray(node?.children) ? node.children.map(renderedText).join("") : "";
}
const renderedButton = (tree, label) => renderNodes(tree).find((node) => node.type === "button" && renderedText(node).replace(/›$/, "").trim() === label);

test("global account offers direct order-state shortcuts and keeps member promotion and verification notices", () => {
  const h = harness(),
    navigations = [];
  h.uni.navigateTo = (value) => navigations.push(value.url);
  const component = renderedComponent(h, "GlobalAccount", {
    user: {
      id: "internal-uuid-must-stay-hidden",
      memberNo: "123",
      nickname: "Synthetic member",
      phoneMasked: "+86***5678",
      phoneVerified: false,
      phoneTestMode: true,
    },
  });
  let tree = component.tree();
  const expected = {
    推广与奖金: "/pages/employee/index",
    收货地址: "/pages/addresses/index",
    我的收藏: "/pages/favorites/index",
    优惠券: "/pages/coupons/index",
    积分与流水: "/pages/points/index",
  };
  const memberMenuOrder = renderNodes(tree)
    .filter((node) => node.type === "button")
    .map((node) => renderedText(node).replace(/›$/, "").trim())
    .filter((label) => Object.hasOwn(expected, label));
  assert.deepEqual(memberMenuOrder, Object.keys(expected));
  for (const [label, route] of Object.entries(expected)) {
    const button = renderedButton(tree, label);
    assert.ok(button, label);
    button.props.onClick();
    assert.equal(navigations.at(-1), route);
  }
  for (const [label, route] of Object.entries({'待付款':'/pages/orders/index?status=PENDING_PAYMENT','待发货':'/pages/orders/index?group=pending_shipment','待收货':'/pages/orders/index?status=SHIPPED','售后':'/pages/orders/index?group=after_sales'})) {
    const shortcut = renderNodes(tree).find(node=>node.type==='button' && renderedText(node).startsWith(label));
    assert.ok(shortcut,label);shortcut.props.onClick();assert.equal(navigations.at(-1),route);
  }
  assert.match(renderedText(tree), /待验证/);
  assert.match(renderedText(tree), /购买前需验证账号/);
  assert.doesNotMatch(renderedText(tree), /internal-uuid/);
  assert.match(renderedText(tree), /会员 ID：123/);
  renderedButton(tree, "更换登录账号").props.onClick();
  assert.equal(navigations.at(-1), "/pages/login/index");
  component.props.user = {
    memberNo: "456",
    nickname: "Verified member",
    phoneMasked: "+86***1234",
    phoneVerified: true,
  };
  tree = component.tree();
  assert.doesNotMatch(renderedText(tree), /待验证|购买前需验证账号/);
  assert.match(renderedText(tree), /会员 ID：456/);
  assert.equal(h.requests.length, 0);
});

test("global mobile home keeps category navigation on one horizontal row and member promotion keeps a deterministic return path", () => {
  const home = readFileSync(resolve(source, "pages/home/index.vue"), "utf8");
  assert.match(home, /class="catalog-side" role="navigation" aria-label="商品分类"/);
  assert.match(home, /\.catalog-side\s*\{[^}]*display:flex;[^}]*flex-wrap:nowrap/);
  assert.match(home, /class="category-icon"/);
  assert.match(home, /\.section-title \.text-button\{[^}]*margin:0 0 0 auto!important/);
  assert.match(home, /\.category-name\s*\{[^}]*text-overflow:ellipsis/);
  assert.match(home, /\.catalog-side\s*\{[^}]*overflow-x:auto/);

  const promotion = readFileSync(resolve(source, "pages/employee/index.vue"), "utf8");
  const brandIdentity = readFileSync(resolve(source, "components/BrandIdentity.vue"), "utf8");
  const storefrontSource = readFileSync(resolve(source, "storefront.ts"), "utf8");
  assert.match(promotion, /memberMode && 'saydian-app-surface promotion-surface'/);
  assert.match(promotion, /v-if="!memberMode" class="legacy-amount"/);
  assert.match(promotion, /buildPromotionPoster/);
  assert.match(promotion, /#d20b27/);
  assert.match(promotion, /saidian-brand-logo\.png/);
  assert.match(promotion, /function backToProfile\(\)\{ uni\.switchTab\(\{ url: "\/pages\/profile\/index"/);
  assert.match(promotion, /请选择开始和结束日期后查询/);
  assert.match(brandIdentity, /saidian-brand-logo\.png/);
  assert.match(storefrontSource, /saidian-brand-logo\.png/);
  assert.doesNotMatch(storefrontSource, /www\.saidian\.cc\/skin\/images\/logo\.png/);
});

test("storefront help and profile source no longer expose invoice navigation", () => {
  const help = readFileSync(resolve(source, "pages/help/index.vue"), "utf8");
  const profile = readFileSync(resolve(source, "pages/profile/index.vue"), "utf8");
  assert.doesNotMatch(help, /发票信息|section=invoice/);
  assert.doesNotMatch(profile, /发票信息|section=invoice/);
  assert.match(profile, /推广与奖金/);
});

test("global account shows three recent orders and opens the selected order detail", () => {
  const h = harness(),
    navigations = [];
  h.uni.navigateTo = (value) => navigations.push(value.url);
  const recentOrders = [1, 2, 3].map((index) => ({
    id: `order-${index}`,
    orderNo: `TEST-${index}`,
    status: index === 1 ? "PENDING_PAYMENT" : "SHIPPED",
    payableCents: index * 1000,
    createdAt: "2026-09-11T00:00:00.000Z",
    items: [
      {
        nameSnapshot: `商品 ${index}`,
        imageSnapshot: `https://example.invalid/${index}.png`,
      },
    ],
  }));
  const component = renderedComponent(h, "GlobalAccount", {
    user: { memberNo: "43", nickname: "会员" },
    recentOrders,
    recentOrdersLoading: false,
    recentOrdersError: "",
  });
  const tree = component.tree(),
    rows = renderNodes(tree).filter((node) => node.props?.class === "recent-order");
  assert.equal(rows.length, 3);
  assert.match(renderedText(tree), /最近订单.*商品 1.*TEST-1/);
  rows[1].props.onClick();
  assert.deepEqual(navigations, ["/pages/order-detail/index?id=order-2"]);
});

test("global and domestic headers expose a real cart-tab shortcut but never employee entry", () => {
  for (const realm of ["global", "domestic"]) {
    const h = harness({ realm }),
      navigations = [];
    h.uni.switchTab = (value) => navigations.push(value.url);
    const tree = renderedComponent(h, "DesktopHeader").tree(),
      button = renderedButton(tree, "购物车");
    assert.ok(button);
    button.props.onClick();
    assert.deepEqual(navigations, ["/pages/cart/index"]);
    assert.doesNotMatch(renderedText(tree), /员工|推广中心/);
    assert.equal(h.requests.length, 0);
  }
});

test("global H5 manifest retains all four customer tabs and its independent route base", () => {
  const h = harness(),
    module = { exports: {} };
  const output = ts.transpileModule(readFileSync(resolve(source, "../vite.config.ts"), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const imports = {
    vite: { defineConfig: (value) => value },
    "@dcloudio/vite-plugin-uni": { default: () => ({ name: "synthetic-uni" }) },
    "@dcloudio/uni-cli-shared": { parseManifestJsonOnce: () => ({}) },
    "./src/realm-config": h.load("realm-config"),
    "./mini-style": { miniSelectors: value => value, miniVueStyles: value => value },
  };
  vm.runInNewContext(output, {
    module,
    exports: module.exports,
    process: { env: { VITE_APP_REALM: "global", UNI_PLATFORM: "h5" } },
    require: (name) => {
      assert.ok(Object.hasOwn(imports, name), name);
      return imports[name];
    },
  });
  const config = module.exports.default,
    transform = config.plugins.find(plugin => plugin.name === "saydian-realm-manifest").transform;
  const pages = JSON.parse(transform(readFileSync(resolve(source, "pages.json"), "utf8"), "uni:pages-json-js").code);
  assert.deepEqual(
    pages.tabBar.list.map((tab) => tab.pagePath),
    ["pages/home/index", "pages/category/index", "pages/cart/index", "pages/profile/index"],
  );
  assert.equal(pages.tabBar.selectedColor, "#245d47");
  assert.equal(config.base, "/saidian-mall/");
  const manifest = JSON.parse(transform('{"h5":{"router":{"mode":"hash"}}}', "uni:manifest-json-js").code);
  assert.equal(manifest.h5.router.base, "/saidian-mall/");
  assert.equal(manifest.h5.router.mode, "hash");
});

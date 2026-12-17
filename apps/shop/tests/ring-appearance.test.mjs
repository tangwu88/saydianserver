import assert from "node:assert/strict";
import test from "node:test";
import { ringAppearanceFixture } from "../../../tools/h5-realm-fixture.mjs";

const base = "https://app.saydian.cn/global/saidian-mall/";
const product = "#/pages/product/index?id=sample";
const source = "?source=say-ring";
function tab(href) {
  const buffer = new Map();
  const location = { href };
  const document = { documentElement: { dataset: {} }, referrer: "" };
  const listeners = {};
  const app = ringAppearanceFixture({
    location, document,
    window: { addEventListener(key, handler) { listeners[key] = handler; } },
    history: { replaceState(_, __, url) { location.href = url; } },
    sessionStorage: {
      setItem(key, value) { buffer.set(key, value); },
      getItem(key) { return buffer.get(key); },
      removeItem(key) { buffer.delete(key); },
    },
  });
  const install = (owner="a") => app.installRingAppearance(() => owner);
  install();
  return { app, buffer, document, location, listeners, install, page: () => document.documentElement.dataset.ringShop };
}

test("same SKU, two tabs, back, refresh and referral never change the other channel", () => {
  const a = tab(base+source+product), b = tab(base+product);
  assert.equal(a.page(),"product");
  assert.equal(b.page(),undefined);
  assert.equal(a.app.ringShopQuery("a+b"),source+"&ref=a%2Bb");
  assert.equal(b.app.ringShopQuery("a+b"),"?ref=a%2Bb");
  for (const path of ["employee","partner","coupon-gift","health-screen-authorize","unknown"]) {
    a.location.href = base+source+"#/pages/"+path+"/index";
    a.listeners.hashchange();
    assert.equal(a.page(),undefined);
  }
  a.location.href = base+source+product;
  a.listeners.popstate();
  assert.equal(a.page(),"product");
  a.location.href = base+product;
  a.listeners.pageshow();
  assert.equal(a.page(),undefined);
  assert.equal(b.page(),undefined);
  for (const url of [base+"catalog/"+source,base+source+"&source=say-ring"+product,
    base+product+"&source=say-ring",base.replace("/global/","/")+source+product]) {
    assert.equal(a.app.ringPage(new URL(url)), undefined);
  }
});

test("only an exact wallet return in the original member session restores the source once", () => {
  for (const [id,owner,ref,applies] of [
    ["sample","a","https://openapi.alipay.com/",true],
    ["sample","b","https://openapi.alipay.com/",false],
    ["other","a","https://openapi.alipay.com/",false],
    ["sample","a","https://alipay.com.example.org/",false],
    ["sample","a","",false],
  ]) {
    const t = tab(base+source+"#/pages/checkout/index");
    t.app.rememberRingPayment("sample","FORM",()=>"a");
    const returned = base+"#/pages/order-detail/index?id="+id;
    t.location.href = returned;
    t.document.referrer = ref;
    t.install(owner);
    assert.equal(t.page(),applies ? "order-detail" : undefined);
    t.location.href = returned;
    t.install(owner);
    assert.equal(t.page(),undefined);
  }
});


test("the marked customer journey stays scoped across all nineteen supported pages", () => {
  const t = tab(base+source);
  assert.equal(t.page(), "home");
  for (const path of "home category search product cart checkout orders order-detail after-sale profile member-profile login addresses address-edit favorites coupons points gift-redemption help".split(" ")) {
    const hash = "#/pages/" + path + "/index?ref=abc";
    t.location.href = base+source+hash;
    t.listeners.hashchange();
    assert.equal(t.page(), path);
    assert.equal(t.app.ringPage(new URL(base+hash)), undefined);
  }
});

test("expired or malformed return never changes the appearance or blocks navigation", () => {
  for (const at of [Date.now()-900001, Date.now()+900001, null, "invalid"]) {
    const t = tab(base+source+product);
    const entry = JSON.stringify({ at, id:"sample", session:"a" });
    t.buffer.set("say-ring:shop-return", at ? entry : "{broken");
    t.location.href = base+"#/pages/order-detail/index?id=sample";
    t.document.referrer = "https://openapi.alipay.com/";
    t.install();
    assert.equal(t.page(), undefined);
    assert.equal(t.buffer.size, 0);
  }
});

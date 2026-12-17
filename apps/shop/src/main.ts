import { createSSRApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import "./styles.scss";
import { bridgeGlobalOAuth } from "./global-oauth";
import { normalizeGlobalEntry } from "./global-navigation";
// #ifdef H5
import { mallOAuthSessionStamp } from "./api";
import { isGlobalMall } from "./realm";
import { installRingAppearance, refreshRingAppearance } from "./ring-appearance";
import "./ring-appearance.scss";
import { installCatalogMetadata } from "./h5-catalog";
// #endif
// Before createApp / remote brand images: scrub OAuth credentials even on a failed callback.
bridgeGlobalOAuth();
normalizeGlobalEntry();
export function createApp() {
  const app = createSSRApp(App);
  app.use(createPinia());
  // #ifdef H5
  if (isGlobalMall) {
    installRingAppearance(mallOAuthSessionStamp);
    app.mixin({ onShow() { void Promise.resolve().then(refreshRingAppearance); } });
  }
  installCatalogMetadata();
  // #endif
  return { app };
}

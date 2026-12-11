const catalogBase = "/global/saidian-mall/catalog/";
const home = "https://app.saydian.cn/global/saidian-mall/";

export function catalogHref(productId?: string) {
  if (
    typeof location === "undefined" ||
    !["app.saydian.cn", "localhost", "127.0.0.1"].includes(location.hostname)
  )
    return "";
  if (!productId) return catalogBase;
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(productId)
    ? catalogBase + "product/" + productId.toLowerCase() + "/"
    : "";
}

/** The HTTP entry is shared by old hash bookmarks and the sign-in / checkout flows. */
export function installCatalogMetadata() {
  const welcome = document.getElementById("catalog-welcome");
  if (!welcome) return;
  const canonical = document.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  const socialUrl = document.querySelector<HTMLMetaElement>(
    'meta[property="og:url"]',
  );
  const robots = document.createElement("meta");
  robots.name = "robots";
  document.head.append(robots);
  function update() {
    const [route, query] = location.hash.slice(1).split("?");
    let target = home;
    let indexable = !route || route === "/" || route === "/pages/home/index";
    if (route === "/pages/category/index") {
      indexable = true;
      target = new URL(catalogBase, home).href;
    }
    if (route === "/pages/product/index") {
      const id = new URLSearchParams(query).get("id");
      const path = id && catalogHref(id);
      if (path) {
        indexable = true;
        target = new URL(path, home).href;
      }
    }
    robots.content = indexable ? "index,follow" : "noindex,follow";
    if (indexable) {
      canonical?.setAttribute("href", target);
      socialUrl?.setAttribute("content", target);
    } else {
      canonical?.removeAttribute("href");
      socialUrl?.removeAttribute("content");
    }
  }
  update();
  window.addEventListener("hashchange", update);
  // Some uni-app navigations use history.pushState instead of a hashchange.
  for (const action of [
    "navigateTo",
    "redirectTo",
    "reLaunch",
    "switchTab",
    "navigateBack",
  ] as const) {
    uni.addInterceptor(action, {
      complete() {
        setTimeout(update, 0);
      },
    });
  }
  welcome.remove();
}

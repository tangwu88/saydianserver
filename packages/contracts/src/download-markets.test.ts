import { describe, expect, it } from "vitest";
import { parseDownloadManifest, downloadPlatforms } from "./download";

const markets = [
  { name: " 华为应用市场 ", url: "https://appgallery.huawei.com/app/test" },
  { name: "应用宝", url: "https://sj.qq.com/appdetail/test" },
];
function manifest(input: unknown = markets, platform = "android") {
  return {
    schemaVersion: 1,
    audience: "internal_test",
    publishedAt: "2026-12-03T00:00:00Z",
    releases: downloadPlatforms.map((p) => ({
      platform: p,
      versionName: "1.0.0",
      buildNumber: 1,
      status: "coming_soon",
      ...(p === platform ? { markets: input } : {}),
    })),
  };
}
describe("Android app market contract", () => {
  it("preserves ordered draft markets and trims names without changing older releases", () => {
    expect(parseDownloadManifest(manifest()).releases[0]?.markets).toEqual(
      markets.map((m) => ({ ...m, name: m.name.trim() })),
    );
    expect(
      parseDownloadManifest(manifest(undefined)).releases[1]?.markets,
    ).toBeUndefined();
    const old = manifest();
    old.releases.forEach((r) => {
      delete r.markets;
    });
    expect(parseDownloadManifest(old)).toEqual(old);
  });
  it.each([
    null,
    {},
    [{ name: "", url: "https://example.com" }],
    [{ name: "市场", url: "javascript:alert(1)" }],
    [{ name: "市场", url: "http://example.com" }],
    [{ name: "市场", url: "https://user:password@example.com" }],
    [...markets, markets[0]],
    Array.from({ length: 21 }, (_, i) => ({
      name: `市场${i}`,
      url: `https://example.com/${i}`,
    })),
  ])("rejects malformed, unsafe, duplicate or oversized lists: %j", (input) => {
    expect(() => parseDownloadManifest(manifest(input))).toThrow();
  });
  it.each(["ios", "harmonyos"])(
    "rejects markets attached to %s",
    (platform) => {
      expect(() => parseDownloadManifest(manifest(markets, platform))).toThrow(
        /Android/,
      );
    },
  );
});

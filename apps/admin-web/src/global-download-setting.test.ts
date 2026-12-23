import { describe, expect, it } from "vitest";
import {
  createGlobalDownloadDraft,
  createCnDownloadDraft,
  cnDownloadEditorToManifest,
  cnDownloadManifestToEditor,
  globalDownloadEditorToManifest,
  globalDownloadManifestFromPublicData,
  globalDownloadManifestToEditor,
  sayRingDownloadEditorToManifest,
  sayRingDownloadManifestFromPublicData,
  sayRingDownloadManifestToEditor,
} from "./global-download-setting";

const manifest = {
  schemaVersion: 1,
  audience: "internal_test",
  realm: "global",
  publishedAt: "2026-09-10T00:00:00Z",
  releases: [
    {
      platform: "android",
      packageId: "cn.saydian.app.global",
      versionName: "0.1.0",
      buildNumber: 1,
      status: "available",
      destination: {
        kind: "direct",
        url: "/global/down/files/global-1.apk",
        fileName: "global-1.apk",
        sizeBytes: 12345,
        sha256: "a".repeat(64),
      },
    },
    {
      platform: "ios",
      packageId: "cn.saydian.app.global",
      versionName: "0.1.0",
      buildNumber: 1,
      status: "coming_soon",
    },
    {
      platform: "harmonyos",
      packageId: "cn.saydian.app.global.hm",
      versionName: "0.1.0",
      buildNumber: 1,
      status: "coming_soon",
    },
  ],
};

describe("international download settings", () => {
  it.each(["saydian-global", "say-ring", "saydian-app-cn"])("retains independent markets across a save and reopen for %s", product => {
    const id = product === "say-ring" ? "cn.saydian.ring" : product === "saydian-app-cn" ? "cc.saidian.app" : "cn.saydian.app.global";
    const markets = [{ name: `市场-${product}`, url: `https://example.com/${product}` }];
    const value = { ...manifest, product, releases: manifest.releases.map(r => ({ ...r,
      packageId: r.platform === "ios" && product === "saydian-app-cn" ? "" : id + (r.platform === "harmonyos" ? ".hm" : ""),
      ...(r.platform === "android" ? { markets, ...(product === "saydian-app-cn" ? { destination: { ...r.destination, fileName: "saydian-app-cn-test.apk", url: "/global/down/files/saydian-app-cn-test.apk" } } : {}) } : {}),
    })) };
    const read = product === "say-ring" ? sayRingDownloadManifestToEditor : product === "saydian-app-cn" ? cnDownloadManifestToEditor : globalDownloadManifestToEditor;
    const write = product === "say-ring" ? sayRingDownloadEditorToManifest : product === "saydian-app-cn" ? cnDownloadEditorToManifest : globalDownloadEditorToManifest;
    const editor = read(value);
    expect(read(write(editor)).releases.android.markets).toEqual(markets);
    const draft = createGlobalDownloadDraft();
    expect(draft.releases.android.markets).toEqual([]);
  });
  it("roundtrips iPhone review status without publishing a TestFlight link", () => {
    const editor = globalDownloadManifestToEditor(manifest);
    editor.releases.ios.versionName = "1.0.1";
    editor.releases.ios.buildNumber = 1013;
    editor.releases.ios.pendingReason = "review";
    editor.releases.ios.url =
      "https://testflight.apple.com/join/unapproved-fixture";
    const saved = globalDownloadEditorToManifest(editor);
    expect(saved.releases[1]).toMatchObject({
      versionName: "1.0.1",
      buildNumber: 1013,
      status: "coming_soon",
      pendingReason: "review",
    });
    expect(saved.releases[1]).not.toHaveProperty("destination");
    expect(
      globalDownloadManifestToEditor(saved).releases.ios.pendingReason,
    ).toBe("review");
    editor.releases.ios.status = "available";
    expect(
      globalDownloadEditorToManifest(editor).releases[1],
    ).not.toHaveProperty("pendingReason");
  });
  it("creates separate empty drafts without invented publication or version data", () => {
    const draft = createGlobalDownloadDraft();
    expect(draft.publishedAt).toBe("");
    for (const release of Object.values(draft.releases)) {
      expect(release.status).toBe("coming_soon");
      expect(release.versionName).toBe("");
      expect(release.buildNumber).toBeUndefined();
      expect(release.url).toBe("");
    }
    expect(() => globalDownloadEditorToManifest(draft)).toThrow(
      "请填写发布时间",
    );
    draft.publishedAt = "2026-09-29T03:28:31.100Z";
    expect(() => globalDownloadEditorToManifest(draft)).toThrow(
      "请填写 Android 版本号",
    );
    draft.releases.android.versionName = "local-unsaved-edit";
    expect(createGlobalDownloadDraft().releases.android.versionName).toBe("");
  });
  it("retains international identity and URLs through editor roundtrips", () => {
    const parsed = globalDownloadManifestFromPublicData({ value: manifest });
    const editor = globalDownloadManifestToEditor(parsed);
    expect(editor.releases.android.url).toBe("/global/down/files/global-1.apk");
    editor.releases.android.versionName = "0.1.1";
    const saved = globalDownloadEditorToManifest(editor);
    expect(saved.realm).toBe("global");
    expect(saved.releases[0]).toMatchObject({
      packageId: "cn.saydian.app.global",
      versionName: "0.1.1",
      destination: { url: "/global/down/files/global-1.apk" },
    });
    expect(saved.releases[1]).not.toHaveProperty("destination");
    expect(saved.releases[2]?.packageId).toBe("cn.saydian.app.global.hm");
  });

  it("rejects manifests without international identity or with another package ID", () => {
    expect(() =>
      globalDownloadManifestFromPublicData({ ...manifest, realm: undefined }),
    ).toThrow(/国际版/);
    expect(() =>
      globalDownloadManifestFromPublicData({
        ...manifest,
        releases: manifest.releases.map((release) => ({
          ...release,
          packageId: "cn.saydian.app",
        })),
      }),
    ).toThrow(/标识/);
  });

  it("rejects domestic paths on both read and save", () => {
    const invalid = {
      ...manifest,
      releases: manifest.releases.map((release) =>
        release.destination
          ? {
              ...release,
              destination: {
                ...release.destination,
                url: "/down/files/global-1.apk",
              },
            }
          : release,
      ),
    };
    expect(() => globalDownloadManifestFromPublicData(invalid)).toThrow(
      /国际版下载地址/,
    );
    const editor = globalDownloadManifestToEditor(manifest);
    editor.releases.android.url = "/down/files/global-1.apk";
    expect(() => globalDownloadEditorToManifest(editor)).toThrow(
      /国际版下载地址/,
    );
  });

  it("keeps shared filename and hash validation for international downloads", () => {
    const editor = globalDownloadManifestToEditor(manifest);
    editor.releases.android.fileName = "other.apk";
    expect(() => globalDownloadEditorToManifest(editor)).toThrow(/文件名/);
  });

  it("roundtrips an Android market link and a backend-uploaded Harmony package", () => {
    const editor = globalDownloadManifestToEditor(manifest);
    editor.releases.android.destinationKind = "market";
    editor.releases.android.url = "https://example.com/say-ring";
    editor.releases.harmonyos = {
      ...editor.releases.harmonyos,
      versionName: "1.0.0",
      buildNumber: 10,
      status: "available",
      destinationKind: "direct",
      url: "/global/api/saydian-app/v2/support/app-package/say-ring-10.hap",
      fileName: "say-ring-10.hap",
      sizeBytes: 123,
      sha256: "c".repeat(64),
    };
    const saved = globalDownloadEditorToManifest(editor);
    expect(saved.releases[0]?.destination).toEqual({
      kind: "market",
      url: "https://example.com/say-ring",
    });
    expect(saved.releases[2]?.destination?.url).toContain("/global/api/");
  });

  it("converts the Say Ring editor values shown in the update dialog into a valid market release", () => {
    const editor = createGlobalDownloadDraft();
    editor.publishedAt = "2026-09-29T03:28:31.100Z";
    for (const release of Object.values(editor.releases)) {
      release.versionName = "0.1.2";
      release.buildNumber = 1;
    }
    editor.releases.android.status = "available";
    editor.releases.android.destinationKind = "market";
    editor.releases.android.url = "https://www.baidu.com/";
    const saved = sayRingDownloadEditorToManifest(editor);
    expect(saved.releases[0]).toMatchObject({
      packageId: "cn.saydian.ring",
      versionName: "0.1.2",
      destination: { kind: "market", url: "https://www.baidu.com/" },
    });
    expect(saved.releases[1]?.status).toBe("coming_soon");
    expect(saved.releases[2]?.status).toBe("coming_soon");
  });

  it("keeps Say Ring package identities isolated from the older global App", () => {
    const sayRingManifest = {
      ...manifest,
      releases: manifest.releases.map((release) => ({
        ...release,
        packageId:
          release.platform === "harmonyos"
            ? "cn.saydian.ring.hm"
            : "cn.saydian.ring",
      })),
    };
    const parsed = sayRingDownloadManifestFromPublicData(sayRingManifest);
    const editor = sayRingDownloadManifestToEditor(parsed);
    const saved = sayRingDownloadEditorToManifest(editor);
    expect(saved.releases).toMatchObject([
      { platform: "android", packageId: "cn.saydian.ring" },
      { platform: "ios", packageId: "cn.saydian.ring" },
      { platform: "harmonyos", packageId: "cn.saydian.ring.hm" },
    ]);
    expect(() => globalDownloadManifestFromPublicData(sayRingManifest)).toThrow(
      /标识/,
    );
    expect(() => sayRingDownloadManifestFromPublicData(manifest)).toThrow(
      /标识/,
    );
  });

  it("derives the hidden coming-soon Harmony identity from the Android version", () => {
    const editor = createGlobalDownloadDraft();
    editor.publishedAt = "2026-09-27T00:00:00Z";
    editor.releases.android = {
      ...editor.releases.android,
      versionName: "0.1.22",
      buildNumber: 1005,
      status: "available",
      url: "/global/down/files/SayRing-0.1.22.apk",
      fileName: "SayRing-0.1.22.apk",
      sizeBytes: 12345,
      sha256: "b".repeat(64),
    };
    editor.releases.ios = {
      ...editor.releases.ios,
      versionName: "0.1.22",
      buildNumber: 1005,
    };

    const saved = sayRingDownloadEditorToManifest(editor);
    expect(saved.releases[2]).toMatchObject({
      platform: "harmonyos",
      packageId: "cn.saydian.ring.hm",
      versionName: "0.1.22",
      buildNumber: 1005,
      status: "coming_soon",
    });
  });

  it.each(["saydian-global", "say-ring"])("preserves uploaded %s packages after saving and reopening", (product) => {
    const editor = createGlobalDownloadDraft();
    editor.publishedAt = "2026-10-06T00:00:00+08:00";
    for (const platform of ["android", "ios", "harmonyos"] as const) {
      Object.assign(editor.releases[platform], { versionName: "1.0.0", buildNumber: 1 });
    }
    const fileName = `${product}-android-123-abcdef01.apk`;
    const url = `/global/api/saydian-app/v2/support/app-package/${fileName}`;
    Object.assign(editor.releases.android, { status: "available", fileName, url, sizeBytes: 123, sha256: "a".repeat(64) });
    const saved = product === "say-ring" ? sayRingDownloadEditorToManifest(editor) : globalDownloadEditorToManifest(editor);
    const reopened = product === "say-ring" ? sayRingDownloadManifestToEditor(saved) : globalDownloadManifestToEditor(saved);
    expect(reopened.releases.android).toMatchObject({ fileName, url, sizeBytes: 123, sha256: "a".repeat(64) });
  });
});


describe("Chinese app update editor", () => {
  it.each(['app_store','testflight'] as const)("retains independent iOS %s and uploaded HarmonyOS values when saved and reopened", kind=>{
    const editor=createCnDownloadDraft();editor.publishedAt='2026-12-09T00:00:00Z';
    Object.assign(editor.releases.android,{versionName:'1.0.1',buildNumber:1016,markets:[{name:'应用宝',url:'https://sj.qq.com/appdetail/test'}]});
    Object.assign(editor.releases.ios,{status:'available',versionName:'1.2.0',buildNumber:1200,destinationKind:kind,url:kind==='app_store'?'https://apps.apple.com/cn/app/id6838541795':'https://testflight.apple.com/join/AbCdEf12'});
    Object.assign(editor.releases.harmonyos,{status:'available',versionName:'1.3.0',buildNumber:1300,destinationKind:'direct',url:'/global/api/saydian-app/v2/support/app-package/saydian-app-cn-harmonyos-test.hap',fileName:'saydian-app-cn-harmonyos-test.hap',sizeBytes:123,sha256:'a'.repeat(64)});
    const manifest=cnDownloadEditorToManifest(editor), reopened=cnDownloadManifestToEditor(manifest);
    expect(reopened.releases).toEqual(editor.releases);
    expect(manifest.releases[1]).toMatchObject({platform:'ios',status:'available',packageId:'cc.saidian.app.cn',destination:{kind}});
    expect(manifest.releases[2]).toMatchObject({platform:'harmonyos',status:'available',packageId:'cc.saidian.app.hm',buildNumber:1300});
  });
  it("opens the known old iOS row with the CN listing and blocks sending it back to Say Ring", () => {
    const draft = createCnDownloadDraft();
    draft.publishedAt = "2026-12-23T07:00:00Z";
    Object.assign(draft.releases.android, { versionName: "1.0.1", buildNumber: 1027 });
    const value = cnDownloadEditorToManifest(draft);
    const stale = {
      ...value, releases: value.releases.map(r => r.platform === "ios" ? {
        ...r, packageId: "", versionName: "1.0.17", buildNumber: 1363, status: "available",
        destination: { kind: "app_store", url: "https://apps.apple.com/cn/app/say-ring/id6816549943" },
      } : r),
    };
    const editor = cnDownloadManifestToEditor(stale);
    expect(editor.releases.ios).toMatchObject({ versionName: "1.0.1", buildNumber: 1105,
      url: "https://apps.apple.com/cn/app/id6838541795" });
    expect(cnDownloadEditorToManifest(editor).releases[1]?.packageId).toBe("cc.saidian.app.cn");
    editor.releases.ios.url = "https://apps.apple.com/cn/app/say-ring/id6816549943";
    expect(() => cnDownloadEditorToManifest(editor)).toThrow(/6838541795/);
  });
  it("preserves explicit pending platform versions and strips unpublished links",()=>{
    const editor=createCnDownloadDraft();editor.publishedAt='2026-12-09T00:00:00Z';
    Object.assign(editor.releases.android,{versionName:'1.0.1',buildNumber:1016});
    Object.assign(editor.releases.ios,{versionName:'2.0.0',buildNumber:2000,pendingReason:'review',url:'https://testflight.apple.com/join/AbCdEf12'});
    const manifest=cnDownloadEditorToManifest(editor);
    expect(manifest.releases[1]).toMatchObject({versionName:'2.0.0',buildNumber:2000,status:'coming_soon',pendingReason:'review'});
    expect(manifest.releases[1]?.destination).toBeUndefined();
    expect(manifest.releases[2]).toMatchObject({versionName:'1.0.1',buildNumber:1016,status:'coming_soon'});
  });
  it("publishes only Android with its own product and package identity", () => {
    const editor = createCnDownloadDraft();
    editor.publishedAt = "2026-10-10T00:00:00Z";
    editor.releases.android = {...editor.releases.android, status: "available", versionName: "1.0.1", buildNumber: 1016, url: "/global/down/files/saydian-app-cn-fixture.apk", fileName: "saydian-app-cn-fixture.apk", sizeBytes: 12345, sha256: "a".repeat(64)};
    const saved = cnDownloadEditorToManifest(editor);
    expect(saved.product).toBe("saydian-app-cn");
    expect(saved.releases[0]).toMatchObject({platform: "android", packageId: "cc.saidian.app", buildNumber: 1016});
    expect(saved.releases.slice(1).every(release => release.status === "coming_soon" && !release.destination)).toBe(true);
    expect(cnDownloadManifestToEditor(saved).releases.android.url).toBe(editor.releases.android.url);
    expect(() => cnDownloadManifestToEditor({...saved, product: "say-ring"})).toThrow();
  });
});

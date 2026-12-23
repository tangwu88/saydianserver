export const downloadPlatforms = ["android", "ios", "harmonyos"] as const;
export type DownloadPlatform = (typeof downloadPlatforms)[number];
export type DownloadReleaseStatus = "available" | "coming_soon";
export type DownloadDestinationKind =
  "direct" | "market" | "testflight" | "app_store";

export interface DownloadDestinationContract {
  kind: DownloadDestinationKind;
  url: string;
  fileName?: string;
  sizeBytes?: number;
  sha256?: string;
}

export interface DownloadReleaseContract {
  platform: DownloadPlatform;
  versionName: string;
  buildNumber: number;
  status: DownloadReleaseStatus;
  pendingReason?: "review";
  destination?: DownloadDestinationContract;
  markets?: DownloadMarketContract[];
}

export interface DownloadMarketContract {
  name: string;
  url: string;
}

export interface DownloadManifestContract {
  schemaVersion: 1;
  audience: "internal_test";
  publishedAt: string;
  releases: DownloadReleaseContract[];
}

/** Published mainland iOS listing. The SKU is not a bundle identifier. */
export const cnIosStore = {
  name: "赛电SayDian",
  subtitle: "智能手表与戒指的活动和睡眠记录",
  packageId: "cc.saidian.app.cn",
  appleId: "6838541795",
  sku: "SAYDIAN-CN-IOS-HK-20261124",
} as const;

/** Adapt only the known, pre-registration CN row on reads. Never rewrite a new submission. */
export function readCnDownloadSetting(input: unknown): unknown {
  const source = recordValue(input, "中文版下载配置无效");
  if (source.realm !== "global" || source.product !== "saydian-app-cn" || !Array.isArray(source.releases))
    return input;
  return {
    ...source,
    releases: source.releases.map((item: unknown) => {
      const row = recordValue(item, "版本配置无效");
      if (row.platform !== "ios" || row.packageId !== "") return row;
      if (row.status === "coming_soon") return { ...row, packageId: cnIosStore.packageId };
      const target = recordValue(row.destination, "下载地址无效");
      if (row.status !== "available" || row.versionName !== "1.0.17" || row.buildNumber !== 1363 ||
          target.kind !== "app_store" || target.url !== "https://apps.apple.com/cn/app/say-ring/id6816549943")
        return row;
      // The independently verified 1.0.1 build is the fallback for that stale row only.
      return {
        platform: "ios", packageId: cnIosStore.packageId, status: "available",
        versionName: "1.0.1", buildNumber: 1105,
        destination: { kind: "app_store", url: `https://apps.apple.com/cn/app/id${cnIosStore.appleId}` },
      };
    }),
  };
}

export function validateCnIosStore(manifest: DownloadManifestContract): void {
  const dest = manifest.releases.find((r) => r.platform === "ios")?.destination;
  if (dest?.kind !== "app_store") return;
  const url = new URL(dest.url);
  const path = /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id([0-9]+)\/?$/i.exec(url.pathname);
  if (url.origin !== "https://apps.apple.com" || url.username || url.password ||
      url.search || url.hash || path?.[1] !== cnIosStore.appleId)
    throw new Error(`赛电SayDian 的 App Store 地址必须指向 Apple ID ${cnIosStore.appleId}`);
}

const directExtensions: Record<Exclude<DownloadPlatform, "ios">, string> = {
  android: ".apk",
  harmonyos: ".hap",
};

export function parseDownloadManifest(
  input: unknown,
): DownloadManifestContract {
  const source = recordValue(input, "下载配置必须是 JSON 对象");
  if (source.schemaVersion !== 1)
    throw new Error("下载配置 schemaVersion 必须为 1");
  if (source.audience !== "internal_test")
    throw new Error("下载配置必须标记为内部测试版");
  const publishedAt = requiredString(source.publishedAt, "publishedAt", 64);
  if (!Number.isFinite(Date.parse(publishedAt)))
    throw new Error("publishedAt 必须是有效时间");
  if (
    !Array.isArray(source.releases) ||
    source.releases.length !== downloadPlatforms.length
  ) {
    throw new Error("下载配置必须同时包含 Android、iPhone 和 HarmonyOS");
  }
  const releases = source.releases.map(parseDownloadRelease);
  for (const platform of downloadPlatforms) {
    if (
      releases.filter((release) => release.platform === platform).length !== 1
    ) {
      throw new Error(`下载配置必须且只能包含一个 ${platform} 版本`);
    }
  }
  return { schemaVersion: 1, audience: "internal_test", publishedAt, releases };
}

function parseDownloadRelease(input: unknown): DownloadReleaseContract {
  const source = recordValue(input, "版本配置必须是 JSON 对象");
  const platform = requiredString(source.platform, "platform", 20);
  if (!(downloadPlatforms as readonly string[]).includes(platform))
    throw new Error("下载平台不受支持");
  const typedPlatform = platform as DownloadPlatform;
  const markets = parseMarkets(source.markets, typedPlatform);
  const versionName = requiredString(
    source.versionName,
    `${platform}.versionName`,
    32,
  );
  const buildNumber = source.buildNumber;
  if (!Number.isInteger(buildNumber) || Number(buildNumber) <= 0) {
    throw new Error(`${platform}.buildNumber 必须是正整数`);
  }
  const status = source.status;
  if (status !== "available" && status !== "coming_soon")
    throw new Error(`${platform}.status 无效`);
  if (
    source.pendingReason !== undefined &&
    (source.pendingReason !== "review" ||
      platform !== "ios" ||
      status !== "coming_soon")
  )
    throw new Error("等待审核仅适用于待开放的 iPhone 版本");
  if (status === "coming_soon") {
    if (source.destination !== undefined && source.destination !== null) {
      throw new Error(`${platform} 待开放时不得配置下载地址`);
    }
    return {
      platform: typedPlatform,
      versionName,
      buildNumber: Number(buildNumber),
      status,
      ...(markets !== undefined ? { markets } : {}),
      ...(source.pendingReason === "review"
        ? { pendingReason: "review" as const }
        : {}),
    };
  }
  const destination = parseDownloadDestination(
    typedPlatform,
    source.destination,
  );
  return {
    platform: typedPlatform,
    versionName,
    buildNumber: Number(buildNumber),
    status,
    destination,
    ...(markets !== undefined ? { markets } : {}),
  };
}

function parseMarkets(
  input: unknown,
  platform: DownloadPlatform,
): DownloadMarketContract[] | undefined {
  if (input === undefined) return undefined;
  if (platform !== "android") throw new Error("应用市场列表仅适用于 Android");
  if (!Array.isArray(input) || input.length > 20)
    throw new Error("Android 应用市场最多配置 20 个");
  const seen = new Set<string>();
  return input.map((entry, index) => {
    const source = recordValue(entry, "应用市场必须包含名称和链接");
    const name = requiredString(source.name, `应用市场 ${index + 1} 名称`, 40);
    const url = requiredString(source.url, `应用市场 ${index + 1} 链接`, 500);
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      throw new Error(`应用市场 ${index + 1} 链接无效`);
    }
    if (target.protocol !== "https:" || target.username || target.password)
      throw new Error("应用市场链接必须使用 HTTPS，且不能包含账号密码");
    const normalized = target.toString();
    if (seen.has(normalized)) throw new Error("应用市场链接不能重复");
    seen.add(normalized);
    return { name, url: normalized };
  });
}

function parseDownloadDestination(
  platform: DownloadPlatform,
  input: unknown,
): DownloadDestinationContract {
  const source = recordValue(input, `${platform}.destination 必须是 JSON 对象`);
  const kind = requiredString(
    source.kind,
    `${platform}.destination.kind`,
    20,
  ) as DownloadDestinationKind;
  const url = requiredString(source.url, `${platform}.destination.url`, 500);
  if (platform === "ios") {
    if (kind !== "testflight" && kind !== "app_store")
      throw new Error("iPhone 只允许 TestFlight 或 App Store 地址");
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      throw new Error("iPhone 下载地址无效");
    }
    const expectedHost =
      kind === "testflight" ? "testflight.apple.com" : "apps.apple.com";
    if (target.protocol !== "https:" || target.hostname !== expectedHost) {
      throw new Error(
        `iPhone ${kind === "testflight" ? "TestFlight" : "App Store"} 地址不受信任`,
      );
    }
    return { kind, url: target.toString() };
  }
  if (kind === "market") {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      throw new Error(`${platform} 应用市场地址无效`);
    }
    if (target.protocol !== "https:" || target.username || target.password) {
      throw new Error(`${platform} 应用市场地址必须使用 HTTPS`);
    }
    return { kind, url: target.toString() };
  }
  if (kind !== "direct") throw new Error(`${platform} 下载方式无效`);
  const fileName = requiredString(
    source.fileName,
    `${platform}.destination.fileName`,
    160,
  );
  const expectedExtension = directExtensions[platform];
  if (
    !/^[A-Za-z0-9._-]+$/.test(fileName) ||
    !fileName.toLowerCase().endsWith(expectedExtension)
  ) {
    throw new Error(`${platform} 安装包文件名无效`);
  }
  const allowedDirectUrls = new Set([
    `/down/files/${fileName}`,
    `/api/saydian-app/v2/support/app-package/${fileName}`,
  ]);
  if (!allowedDirectUrls.has(url))
    throw new Error(`${platform} 下载地址必须与文件名一致`);
  const sizeBytes = source.sizeBytes;
  if (!Number.isInteger(sizeBytes) || Number(sizeBytes) <= 0)
    throw new Error(`${platform}.sizeBytes 必须是正整数`);
  const sha256 = requiredString(
    source.sha256,
    `${platform}.destination.sha256`,
    64,
  ).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256))
    throw new Error(`${platform}.sha256 无效`);
  return { kind, url, fileName, sizeBytes: Number(sizeBytes), sha256 };
}

function recordValue(input: unknown, message: string): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error(message);
  return input as Record<string, unknown>;
}

function requiredString(
  input: unknown,
  field: string,
  maxLength: number,
): string {
  if (typeof input !== "string") throw new Error(`${field} 必须是字符串`);
  const value = input.trim();
  if (!value || value.length > maxLength) throw new Error(`${field} 长度无效`);
  return value;
}

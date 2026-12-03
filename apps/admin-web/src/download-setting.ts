import {
  downloadPlatforms,
  parseDownloadManifest,
  type DownloadDestinationKind,
  type DownloadManifestContract,
  type DownloadPlatform,
  type DownloadReleaseStatus,
  type DownloadMarketContract,
} from "@saydian/app-contracts/download";

export interface DownloadReleaseEditor {
  platform: DownloadPlatform;
  versionName: string;
  buildNumber: number | undefined;
  status: DownloadReleaseStatus;
  pendingReason?: "review";
  destinationKind: DownloadDestinationKind;
  url: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  markets: DownloadMarketContract[];
}

export interface DownloadManifestEditor {
  publishedAt: string;
  releases: Record<DownloadPlatform, DownloadReleaseEditor>;
}

export function downloadManifestFromPublicData(
  input: unknown,
): DownloadManifestContract {
  const candidate = isRecord(input) && "value" in input ? input.value : input;
  return parseDownloadManifest(candidate);
}

export function downloadManifestToEditor(
  input: unknown,
): DownloadManifestEditor {
  const manifest = downloadManifestFromPublicData(input);
  const releases = Object.fromEntries(
    manifest.releases.map((release) => [
      release.platform,
      {
        platform: release.platform,
        versionName: release.versionName,
        buildNumber: release.buildNumber,
        status: release.status,
        ...(release.pendingReason
          ? { pendingReason: release.pendingReason }
          : {}),
        destinationKind:
          release.destination?.kind ??
          (release.platform === "ios" ? "testflight" : "direct"),
        url: release.destination?.url ?? "",
        fileName: release.destination?.fileName ?? "",
        sizeBytes: release.destination?.sizeBytes ?? 0,
        sha256: release.destination?.sha256 ?? "",
        markets: (release.markets ?? []).map((market) => ({ ...market })),
      } satisfies DownloadReleaseEditor,
    ]),
  ) as Record<DownloadPlatform, DownloadReleaseEditor>;
  return { publishedAt: manifest.publishedAt, releases };
}

export function downloadEditorToManifest(
  editor: DownloadManifestEditor,
): DownloadManifestContract {
  if (!editor.publishedAt.trim()) {
    throw new Error("请填写发布时间，或点击“设为现在”");
  }
  const platformLabels: Record<DownloadPlatform, string> = {
    android: "Android",
    ios: "iPhone",
    harmonyos: "HarmonyOS",
  };
  for (const platform of downloadPlatforms) {
    const release = editor.releases[platform];
    if (!release.versionName.trim()) {
      throw new Error(
        `请填写 ${platformLabels[platform]} 版本号（待开放也需要版本号）`,
      );
    }
    if (
      !Number.isInteger(release.buildNumber) ||
      Number(release.buildNumber) <= 0
    ) {
      throw new Error(`请填写 ${platformLabels[platform]} 构建号（正整数）`);
    }
  }
  const releases = downloadPlatforms.map((platform) => {
    const release = editor.releases[platform];
    const base = {
      platform,
      versionName: release.versionName,
      buildNumber: Number(release.buildNumber),
      status: release.status,
      ...(platform === "android" && release.markets.length
        ? { markets: release.markets }
        : {}),
    };
    if (release.status === "coming_soon")
      return {
        ...base,
        ...(platform === "ios" && release.pendingReason
          ? { pendingReason: release.pendingReason }
          : {}),
      };
    if (platform === "ios") {
      return {
        ...base,
        destination: {
          kind: release.destinationKind,
          url: release.url,
        },
      };
    }
    if (release.destinationKind === "market") {
      return {
        ...base,
        destination: {
          kind: "market" as const,
          url: release.url,
        },
      };
    }
    return {
      ...base,
      destination: {
        kind: "direct" as const,
        url: release.url,
        fileName: release.fileName,
        sizeBytes: Number(release.sizeBytes),
        sha256: release.sha256,
      },
    };
  });
  return parseDownloadManifest({
    schemaVersion: 1,
    audience: "internal_test",
    publishedAt: editor.publishedAt,
    releases,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

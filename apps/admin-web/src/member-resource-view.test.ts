import { readFileSync } from "node:fs";
import ts from "typescript";
import { computed, reactive, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { canAdminResource } from "@saydian/app-contracts";
import { createGlobalDownloadDraft, createSayRingDownloadDraft, globalDownloadEditorToManifest, globalDownloadManifestToEditor, sayRingDownloadEditorToManifest, sayRingDownloadManifestToEditor } from "./global-download-setting";
import { downloadManifestToEditor as originalManifestToEditor, downloadEditorToManifest as originalEditorToManifest } from "./download-setting";
import { createLegalDocumentDraft, legalDocumentEditorFromRow, legalDocumentPayload, legalDocumentTypeLabel, legalProductForDocumentType, legalProductLabel, selectLegalDocumentProduct, selectLegalDocumentType } from "./legal-document-editor";
import { healthDeviceSource, healthMetricLabel, healthRawJson, healthTime } from "./health-display";
import { groupCnDisplaySettings } from "./cn-settings";
import { groupSayRingDisplaySettings } from "./say-ring-settings";
import { PackageUploadError, uploadAppPackageChunks as uploadPackage } from "./app-package-upload";

const envelope = (items: Record<string, unknown>[] = [], total = items.length) => ({ data: { data: { items, total, page: 1, pageSize: 30 } } });
const member = {
  id: "internal-uuid",
  memberNo: "10001",
  emailMasked: "m***@example.invalid",
  emailVerified: false,
  emailVerificationStatus: "UNVERIFIED",
  mobile: null,
  mobileVerified: false,
  mobileVerificationStatus: "NOT_PROVIDED",
  verificationVersion: "2026-09-11T00:00:00.000Z",
  nickname: "Test member",
  status: "ACTIVE",
  healthRecordCount: 0,
};

// Exercise the actual SFC logic with controlled network completion order.
function harness(roles = ["SUPER_ADMIN"], readableErrorMessage = "网络不可用，请检查后重试") {
  const sfc = readFileSync(new URL("./views/ResourceView.vue", import.meta.url), "utf8");
  const source = ts.createSourceFile("view.ts", sfc.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]!, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const printer = ts.createPrinter();
  const code = ts.transpileModule(
    source.statements
      .filter((statement) => !ts.isImportDeclaration(statement))
      .map((statement) => printer.printNode(ts.EmitHint.Unspecified, statement, source))
      .join("\n"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    },
  ).outputText;
  const api = {
    get: vi.fn(async (..._args: any[]): Promise<any> => envelope()),
    patch: vi.fn(async () => ({})),
    post: vi.fn(async () => ({})),
    delete: vi.fn(async () => ({})),
  };
  const messages = { error: vi.fn(), success: vi.fn() };
  const prompt = vi.fn(async (..._args: any[]): Promise<any> => ({
    value: "合成会员反馈核对",
  }));
  const confirm = vi.fn(async (..._args: any[]): Promise<any> => "confirm");
  const route = reactive({ params: { resource: "members" } });
  const watch = vi.fn();
  const onBeforeUnmount = vi.fn();
  const uploadAppPackageChunks = vi.fn();
  const deps = {
    legalProductLabel,
    uploadAppPackageChunks,
    PackageUploadError,
    computed,
    groupSayRingDisplaySettings,
    groupCnDisplaySettings,
    ref,
    watch,
    onBeforeUnmount,
    useRoute: () => route,
    api,
    canAdminResource,
    getAdminRoles: () => roles,
    ElMessage: messages,
    ElMessageBox: { prompt, confirm },
    responseData: (response: any) => response.data.data,
    readableError: () => readableErrorMessage,
    createGlobalDownloadDraft,
    originalManifestToEditor,
    originalEditorToManifest,
    createSayRingDownloadDraft,
    globalDownloadEditorToManifest,
    globalDownloadManifestToEditor,
    sayRingDownloadEditorToManifest,
    sayRingDownloadManifestToEditor,
    createLegalDocumentDraft,
    legalDocumentEditorFromRow,
    legalDocumentPayload,
    legalDocumentTypeLabel,
    legalProductForDocumentType,
    selectLegalDocumentProduct,
    selectLegalDocumentType,
    healthDeviceSource,
    healthMetricLabel,
    healthRawJson,
    healthTime,
  };
  const instance = new Function(...Object.keys(deps), code + "\nreturn { cancelPackageUploads, uploadAppPackage, packageFiles, packageUploadStatus, packageUploadErrors, packageUploading, load, productPageSize, productCategoryId, changeProductCategory, changeProductPagination, searchMembers, changeCommercePage, viewHealth, contactVerificationLabel, canManageMemberVerification, onMemberContactInput, editable, resetResourceView, withDownloadSetting, openCreate, openEdit, save, loadCommerceProductBySku, deleteCommerceProduct, payloadForResource, validateCouponPeriod, openFeedback, saveFeedback, openHealthReport, openMemberDevices, openDeviceDetails, changeDeviceHistoryTab, loadDeviceMeasurements, changeDeviceMeasurementPage, closeDeviceDetails, localDateTime, articleCategoryLabel, articleCategorySelectionValid, changeContentLocale, selectableArticleCategories, articleCategoryOptions, articleCategoriesReady, originalArticleCategoryId, memberReferralOptions, erpLookupBusy, erpLookupError, rows, visibleRows, appProductFilter, columns, resourceMeta, currentPage, search, dialogVisible, detailRows, form, loading, loadError, render, dialogTitle, feedbackVisible, feedbackForm, feedbackSaving, healthReportVisible, healthReportRow, memberDevicesVisible, memberDevicesLoading, memberDeviceMember, memberDevices, deviceDetailVisible, deviceDetailLoading, deviceDetail, deviceConnections, deviceHistoryTab, deviceMeasurements, deviceMeasurementsLoading, deviceMeasurementsMessage, deviceMeasurementPage, deviceMeasurementTotal, contentProductLabel, rowProducts, appendProductGalleryImage }; ")(...Object.values(deps));
  return {
    ...instance,
    api,
    messages,
    prompt,
    confirm,
    route,
    watch,
    onBeforeUnmount,
    sfc,
    uploadAppPackageChunks,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function selectDeviceHistoryTab(h: ReturnType<typeof harness>, name: string) {
  h.deviceHistoryTab.value = name;
  await h.changeDeviceHistoryTab(name);
}

describe("package upload feedback", () => {
  function setup() {
    const h = harness(); h.route.params.resource = "settings";
    h.form.value = { key: "say_ring_app_update", downloadEditor: createSayRingDownloadDraft() };
    h.dialogVisible.value = true;
    const old = { fileName: "say-ring-android-old.apk", sizeBytes: 100, sha256: "old-hash", url: "/old.apk" };
    Object.assign(h.form.value.downloadEditor.releases.android, old);
    const file = new File([new Uint8Array([80, 75, 3, 4])], "SayRing-new.apk");
    const input = { files: [file], value: "selected" };
    return { h, old, file, input, upload: () => h.uploadAppPackage("android", { target: input }) };
  }
  it("retains the original name and verified success after clearing the native input, including a same-file reupload", async () => {
    const { h, file, input, upload } = setup();
    const metadata = { fileName: "say-ring-android-new.apk", url: "/new.apk", sizeBytes: file.size, sha256: "new-hash" };
    h.uploadAppPackageChunks.mockResolvedValue(metadata);
    await upload();
    expect(input.value).toBe("");
    expect(h.packageFiles.value.android).toEqual({ name: file.name, size: file.size, state: "uploaded" });
    expect(h.form.value.downloadEditor.releases.android).toMatchObject(metadata);
    expect(h.sfc).toContain('input hidden :aria-label="platform.label');
    expect(h.sfc).toContain('文件已校验保存，点击底部“保存”后发布');
    await upload(); expect(h.uploadAppPackageChunks).toHaveBeenCalledTimes(2);
    expect(h.api.patch).not.toHaveBeenCalled(); // Uploading never publishes the manifest.
  });
  it("shows in-flight bytes and timing while keeping old metadata until verification", async () => {
    const { h, old, upload } = setup(), pending = deferred<any>();
    h.uploadAppPackageChunks.mockImplementation((...args: Parameters<typeof uploadPackage>) => {
      const progress = args[3];
      progress({ stage: "uploading", percent: 25, uploadedBytes: 1024 * 1024, totalBytes: 4 * 1024 * 1024, bytesPerSecond: 256 * 1024, remainingSeconds: 12 });
      return pending.promise;
    });
    const task = upload();
    expect(h.packageFiles.value.android.state).toBe("uploading");
    expect(h.packageUploadStatus.value.android).toContain("1.0 MB / 4.0 MB，平均 256 KB/s，预计剩余 0分12秒");
    expect(h.form.value.downloadEditor.releases.android).toMatchObject(old);
    pending.reject(new PackageUploadError("校验失败")); await task;
    expect(h.packageFiles.value.android.state).toBe("failed");
    expect(h.packageUploadErrors.value.android).toBe("校验失败");
    expect(h.form.value.downloadEditor.releases.android).toMatchObject(old);
    expect(h.messages.success).not.toHaveBeenCalled();
  });
  it("shows cancellation and ignores a completion from a closed editor", async () => {
    const first = setup();
    first.h.uploadAppPackageChunks.mockImplementation((...args: Parameters<typeof uploadPackage>) => new Promise((_resolve, reject) => args[4].addEventListener("abort", () => reject(new PackageUploadError("已取消上传")))));
    const cancelled = first.upload();
    const signal = first.h.uploadAppPackageChunks.mock.calls[0]![4];
    // The cancel control aborts the controller kept by the actual SFC.
    first.h.cancelPackageUploads(); await cancelled;
    expect(signal.aborted).toBe(true);
    expect(first.h.packageFiles.value.android.state).toBe("cancelled");
    expect(first.h.messages.success).not.toHaveBeenCalled();
    first.h.dialogVisible.value = false;
    first.h.watch.mock.calls.find(([source]: any[]) => source === first.h.dialogVisible)![1](false);
    expect(first.h.packageFiles.value).toEqual({});

    const second = setup(), pending = deferred<any>(); second.h.uploadAppPackageChunks.mockReturnValue(pending.promise);
    const stale = second.upload(); second.h.dialogVisible.value = false;
    pending.resolve({ fileName: "ignored.apk" }); await stale;
    expect(second.h.form.value.downloadEditor.releases.android).toMatchObject(second.old);
    expect(second.h.messages.success).not.toHaveBeenCalled();
  });
});

describe("international member admin list", () => {
  it("shows fixed numeric-ID columns, including on empty lists", async () => {
    const h = harness();
    expect(h.columns.value).toEqual(["avatarUrl", "memberNo", "promotionCode", "emailMasked", "mobile", "nickname", "partnerId", "partner", "referrerProfile", "pointBalanceCents", "status", "createdAt"]);
    expect(h.sfc).toContain("邮箱、会员编号、手机号、昵称或推广码");
    expect(h.sfc).toContain("scope.row.referrerProfile.avatarUrl");
    expect(h.sfc).toContain("scope.row.referrerProfile.mobile");
    expect(h.sfc).toContain("scope.row.referrerProfile.referralCode");
    expect(h.columns.value).not.toContain("id");
    await h.load();
    expect(h.api.get).toHaveBeenCalledExactlyOnceWith("/members", {
      params: { page: 1, pageSize: 30 },
    });
    expect(h.columns.value).toHaveLength(12);
    expect(h.resourceMeta.value.total).toBe(0);
  });

  it("keeps device columns readable when no connection has been reported yet", async () => {
    const h = harness();
    h.route.params.resource = "devices";
    expect(h.columns.value).toEqual(["memberNo", "memberNickname", "bluetoothName", "model", "deviceIdentifier", "macAddress", "firmware", "lastSeenAt", "status"]);
    await h.load();
    expect(h.api.get).toHaveBeenCalledExactlyOnceWith("/devices", { params: {} });
    expect(h.sfc).toContain("设备标识由 App 上报标识单向生成");
    expect(h.sfc).toContain("查看详情");
    expect(h.sfc).toContain("resource === 'devices' && column === 'status'");
  });

  it("loads one device's newest connection history into the detail dialog", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          device: {
            id: "00000000-0000-4000-8000-000000000001",
            memberNo: "13",
            memberNickname: "Saydian user",
            deviceIdentifier: "DEV-00112233-44556677",
            bluetoothName: "SD-Watch-W9S",
            model: "W9S",
            macAddress: "AA:BB:CC:DD:EE:FF",
          },
          connections: [
            {
              id: "00000000-0000-4000-8000-000000000002",
              connectedAt: "2026-10-01T03:00:00.000Z",
              deviceIdentifier: "DEV-00112233-44556677",
              bluetoothName: "SD-Watch-W9S",
              model: "W9S",
              macAddress: "AA:BB:CC:DD:EE:FF",
              rawPayload: "deviceId=veepoo:WATCH | model=W9S",
            },
          ],
        },
      },
    });

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });

    expect(h.api.get).toHaveBeenCalledExactlyOnceWith(
      "/devices/00000000-0000-4000-8000-000000000001/connections",
    );
    expect(h.deviceHistoryTab.value).toBe("connections");
    expect(h.prompt).not.toHaveBeenCalled();
    expect(h.deviceDetailVisible.value).toBe(true);
    expect(h.deviceDetail.value.memberNo).toBe("13");
    expect(h.deviceDetail.value.deviceIdentifier).toBe("DEV-00112233-44556677");
    expect(h.deviceConnections.value).toHaveLength(1);
    expect(h.deviceConnections.value[0].rawPayload).toContain("deviceId=veepoo:WATCH");
    expect(h.deviceMeasurements.value).toEqual([]);
    expect(h.sfc).toContain("原始上报数据");
    expect(h.sfc).toContain("测量记录");
    expect(h.localDateTime("not-a-date")).toBe("—");
  });

  it("requires a reason before a health auditor reads a device's measurement history", async () => {
    const h = harness(["HEALTH_AUDITOR"]);
    const id = "00000000-0000-4000-8000-000000000001";
    h.api.get.mockResolvedValueOnce(envelope()).mockResolvedValueOnce({
      data: { data: { records: [{ id: "record-1", metric: "heart_rate", observedAt: "2026-10-01T03:00:00.000Z", timezoneOffsetMinutes: 480, values: { bpm: 60 }, deviceIdentifier: "DEV-00112233-44556677", sourceModel: "W9S", sourceMeasurementSource: "wearable" }] } },
    });

    await h.openDeviceDetails({ id });

    expect(h.prompt).not.toHaveBeenCalled();
    expect(h.api.get).toHaveBeenCalledOnce();
    await selectDeviceHistoryTab(h, "measurements");

    expect(h.prompt).toHaveBeenCalledOnce();
    expect(h.api.get).toHaveBeenLastCalledWith(`/devices/${id}/measurements`, {
      params: { page: 1, pageSize: 50, reason: "合成会员反馈核对" },
    });
    expect(h.deviceMeasurements.value[0].deviceIdentifier).toBe("DEV-00112233-44556677");
    expect(h.deviceMeasurementsMessage.value).toBe("");
  });

  it("does not request device measurements for admins without raw-health access", async () => {
    const h = harness(["READ_ONLY"]);

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    await selectDeviceHistoryTab(h, "measurements");

    expect(h.api.get).toHaveBeenCalledOnce();
    expect(h.deviceMeasurements.value).toEqual([]);
    expect(h.deviceMeasurementsMessage.value).toContain("无权查看");
  });

  it("keeps connection history available when an auditor cancels sensitive measurement access", async () => {
    const h = harness(["HEALTH_AUDITOR"]);
    h.api.get.mockResolvedValueOnce({ data: { data: { connections: [{ id: "connection-1" }] } } });
    h.prompt.mockRejectedValueOnce(new Error("cancelled"));

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    await selectDeviceHistoryTab(h, "measurements");

    expect(h.deviceConnections.value).toEqual([{ id: "connection-1" }]);
    expect(h.api.get).toHaveBeenCalledOnce();
    expect(h.deviceMeasurementsMessage.value).toBe("已取消查看测量记录");
    expect(h.deviceMeasurementsLoading.value).toBe(false);
  });

  it("shows measurement-read failures without discarding connection history", async () => {
    const h = harness(["SUPER_ADMIN"], "健康记录读取失败");
    h.api.get.mockResolvedValueOnce({ data: { data: { connections: [{ id: "connection-1" }] } } })
      .mockRejectedValueOnce(new Error("request failed"));

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    await selectDeviceHistoryTab(h, "measurements");

    expect(h.deviceConnections.value).toEqual([{ id: "connection-1" }]);
    expect(h.deviceMeasurements.value).toEqual([]);
    expect(h.deviceMeasurementsMessage.value).toBe("健康记录读取失败");
  });

  it("loads later measurement pages with the same audited reason", async () => {
    const h = harness(["HEALTH_AUDITOR"]);
    const id = "00000000-0000-4000-8000-000000000001";
    h.api.get.mockResolvedValueOnce(envelope()).mockResolvedValueOnce({ data: { data: { records: [], total: 130 } } })
      .mockResolvedValueOnce({ data: { data: { records: [{ id: "older-record" }], total: 130 } } });

    await h.openDeviceDetails({ id });
    await selectDeviceHistoryTab(h, "measurements");
    h.changeDeviceMeasurementPage(2);
    await vi.waitFor(() => expect(h.deviceMeasurements.value).toEqual([{ id: "older-record" }]));

    expect(h.deviceMeasurementPage.value).toBe(2);
    expect(h.deviceMeasurementTotal.value).toBe(130);
    expect(h.api.get).toHaveBeenLastCalledWith(`/devices/${id}/measurements`, {
      params: { page: 2, pageSize: 50, reason: "合成会员反馈核对" },
    });
  });

  it("reuses a loaded measurement tab and resets it when another device opens", async () => {
    const h = harness();
    const first = "00000000-0000-4000-8000-000000000001";
    const second = "00000000-0000-4000-8000-000000000002";
    h.api.get.mockResolvedValueOnce(envelope()).mockResolvedValueOnce({ data: { data: { records: [], total: 0 } } })
      .mockResolvedValueOnce(envelope()).mockResolvedValueOnce({ data: { data: { records: [{ id: "second-device-record" }], total: 1 } } });

    await h.openDeviceDetails({ id: first });
    await selectDeviceHistoryTab(h, "measurements");
    await selectDeviceHistoryTab(h, "connections");
    await selectDeviceHistoryTab(h, "measurements");
    expect(h.api.get).toHaveBeenCalledTimes(2);

    await h.openDeviceDetails({ id: second });
    expect(h.deviceHistoryTab.value).toBe("connections");
    expect(h.deviceMeasurements.value).toEqual([]);
    expect(h.api.get).toHaveBeenCalledTimes(3);
    await selectDeviceHistoryTab(h, "measurements");
    expect(h.api.get).toHaveBeenLastCalledWith(`/devices/${second}/measurements`, { params: { page: 1, pageSize: 50 } });
    expect(h.deviceMeasurements.value).toEqual([{ id: "second-device-record" }]);
  });

  it("ignores an old measurement response after a different device opens", async () => {
    const h = harness();
    const pending = deferred<any>();
    h.api.get.mockResolvedValueOnce(envelope()).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(envelope());

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    const read = selectDeviceHistoryTab(h, "measurements");
    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000002" });
    pending.resolve({ data: { data: { records: [{ id: "old-device-record" }], total: 1 } } });
    await read;

    expect(h.deviceHistoryTab.value).toBe("connections");
    expect(h.deviceMeasurements.value).toEqual([]);
    expect(h.deviceMeasurementsLoading.value).toBe(false);
  });

  it("does not duplicate a measurement request while its tab is loading", async () => {
    const h = harness();
    const pending = deferred<any>();
    h.api.get.mockResolvedValueOnce(envelope()).mockReturnValueOnce(pending.promise);

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    const read = selectDeviceHistoryTab(h, "measurements");
    await selectDeviceHistoryTab(h, "connections");
    await selectDeviceHistoryTab(h, "measurements");
    expect(h.api.get).toHaveBeenCalledTimes(2);
    expect(h.deviceMeasurementsLoading.value).toBe(true);
    pending.resolve({ data: { data: { records: [], total: 0 } } });
    await read;
    expect(h.deviceMeasurementsLoading.value).toBe(false);
  });

  it("retries a failed measurement read when its tab is selected again", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce(envelope()).mockRejectedValueOnce(new Error("request failed"))
      .mockResolvedValueOnce({ data: { data: { records: [{ id: "retry-record" }], total: 1 } } });

    await h.openDeviceDetails({ id: "00000000-0000-4000-8000-000000000001" });
    await selectDeviceHistoryTab(h, "measurements");
    await selectDeviceHistoryTab(h, "connections");
    await selectDeviceHistoryTab(h, "measurements");
    expect(h.api.get).toHaveBeenCalledTimes(3);
    expect(h.deviceMeasurements.value).toEqual([{ id: "retry-record" }]);
    expect(h.deviceMeasurementsMessage.value).toBe("");
  });

  it("retries the failed later page when the measurement tab is selected again", async () => {
    const h = harness();
    const id = "00000000-0000-4000-8000-000000000001";
    h.api.get.mockResolvedValueOnce(envelope())
      .mockResolvedValueOnce({ data: { data: { records: [{ id: "first-page" }], total: 130 } } })
      .mockRejectedValueOnce(new Error("page failed"))
      .mockResolvedValueOnce({ data: { data: { records: [{ id: "second-page" }], total: 130 } } });

    await h.openDeviceDetails({ id });
    await selectDeviceHistoryTab(h, "measurements");
    await h.loadDeviceMeasurements(2);
    expect(h.deviceMeasurementsMessage.value).toContain("网络不可用");
    await selectDeviceHistoryTab(h, "connections");
    await selectDeviceHistoryTab(h, "measurements");
    expect(h.api.get).toHaveBeenCalledTimes(4);
    expect(h.api.get).toHaveBeenLastCalledWith(`/devices/${id}/measurements`, { params: { page: 2, pageSize: 50 } });
    expect(h.deviceMeasurements.value).toEqual([{ id: "second-page" }]);
    expect(h.deviceMeasurementPage.value).toBe(2);
  });

  it("opens the selected member's device list from the member action", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          member: { memberNo: "13", memberNickname: "Saydian user" },
          devices: [
            {
              id: "00000000-0000-4000-8000-000000000001",
              deviceIdentifier: "DEV-00112233-44556677",
              bluetoothName: "SD-Watch-W9S",
              model: "W9S",
              macAddress: null,
              status: "BOUND",
            },
          ],
        },
      },
    });

    await h.openMemberDevices({
      id: "00000000-0000-4000-8000-000000000010",
      memberNo: "13",
      nickname: "Saydian user",
    });

    expect(h.api.get).toHaveBeenCalledWith(
      "/members/00000000-0000-4000-8000-000000000010/devices",
    );
    expect(h.memberDevicesVisible.value).toBe(true);
    expect(h.memberDeviceMember.value.memberNo).toBe("13");
    expect(h.memberDevices.value).toHaveLength(1);
    expect(h.sfc).toContain("查看设备");
    expect(h.sfc).toContain("连接记录");
  });

  it("searches and pages on the server while preserving zero counts and missing values", async () => {
    const h = harness();
    h.currentPage.value = 4;
    h.search.value = "10001";
    h.api.get.mockResolvedValueOnce(envelope([member], 65));
    await h.searchMembers();
    expect(h.api.get.mock.calls[0][1].params).toEqual({
      page: 1,
      pageSize: 30,
      search: "10001",
    });
    expect(h.resourceMeta.value.total).toBe(65);
    expect(h.render(h.rows.value[0].healthRecordCount)).toBe("0");
    expect(h.render(h.rows.value[0].mobile)).toBe("—");
    await h.changeCommercePage(2);
    expect(h.api.get.mock.calls[1][1].params).toEqual({
      page: 2,
      pageSize: 30,
      search: "10001",
    });
  });

  it("shows verification states and moves profile and verification changes into the super-admin editor", async () => {
    const h = harness();
    const row = {
      ...member,
      mobile: "+8613812348888",
      mobileVerified: true,
      mobileVerificationStatus: "VERIFIED",
    };
    expect(h.contactVerificationLabel(row, "email")).toBe("未验证");
    expect(h.contactVerificationLabel(row, "mobile")).toBe("已验证");
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          id: row.id,
          memberNo: row.memberNo,
          nickname: row.nickname,
          status: "ACTIVE",
          avatarUrl: "https://cdn.example.invalid/avatar.png",
          gender: "FEMALE",
          birthday: "1990-01-02",
          heightCm: 168.5,
          weightKg: 56.2,
          mobile: "+8613812348888",
          mobileVerified: true,
          email: "member@example.invalid",
          emailVerified: false,
          verificationVersion: row.verificationVersion,
        },
      },
    });
    await h.openEdit(row);
    expect(h.api.get).toHaveBeenNthCalledWith(1, "/members/internal-uuid/profile");
    expect(h.api.get).toHaveBeenNthCalledWith(2, "/commerce-employees");
    expect(h.dialogVisible.value).toBe(true);
    expect(h.dialogTitle.value).toBe("编辑会员 10001");
    expect(h.form.value).toMatchObject({
      avatarUrl: "https://cdn.example.invalid/avatar.png",
      gender: "FEMALE",
      birthday: "1990-01-02",
      heightCm: 168.5,
      weightKg: 56.2,
      mobile: "+8613812348888",
      mobileVerified: true,
      emailVerified: false,
    });

    h.onMemberContactInput("mobile", "+8613912348888");
    expect(h.form.value.mobileVerified).toBe(false);
    h.form.value.mobileVerified = true;
    h.form.value.emailVerified = true;
    await h.save();
    expect(h.api.patch).toHaveBeenCalledExactlyOnceWith("/members/internal-uuid/profile", {
      nickname: "Test member",
      avatarUrl: "https://cdn.example.invalid/avatar.png",
      gender: "FEMALE",
      birthday: "1990-01-02",
      heightCm: 168.5,
      weightKg: 56.2,
      mobile: "+8613912348888",
      email: "member@example.invalid",
      status: "ACTIVE",
      mobileVerified: true,
      emailVerified: true,
      referralEmployeeId: null,
      expectedUpdatedAt: "2026-09-11T00:00:00.000Z",
    });
    expect(h.confirm).toHaveBeenCalledOnce();
    expect(h.messages.success).toHaveBeenCalledWith("会员资料已保存");
    expect(h.api.patch.mock.calls.some((call: unknown[]) => String(call[0]).endsWith("/verification"))).toBe(false);

    const readonly = harness(["APP_OPERATIONS"]);
    await readonly.openEdit({ ...member });
    expect(readonly.editable.value).toBe(false);
    expect(readonly.api.get).not.toHaveBeenCalled();
    expect(readonly.api.patch).not.toHaveBeenCalled();
  });

  it("renders the member-filled profile fields with friendly Chinese controls", () => {
    const sfc = readFileSync(new URL("./views/ResourceView.vue", import.meta.url), "utf8");
    for (const label of ["会员填写的基本资料", "姓名/昵称", "出生日期", "身高", "体重", "头像", "推广上级 ID", "当前积分", "调整金额", "调整原因", "新密码"]) {
      expect(sfc).toContain(label);
    }
    expect(sfc).not.toContain('content-position="left">修改登录密码</el-divider>');
    expect(sfc).not.toContain("确认新密码");
    expect(sfc).toContain('value-format="YYYY-MM-DD"');
    expect(sfc).toContain(':disabled-date="memberBirthdayDisabled"');
  });

  it.each(["", "0", "0.00"])("keeps missing measurements empty and treats %j points as no adjustment", async (pointAdjustment) => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({ data: { data: { ...member, mobile: null, email: null, heightCm: null, weightKg: null } } });
    await h.openEdit(member);
    expect(h.form.value).toMatchObject({ heightCm: null, weightKg: null });
    h.form.value.pointAdjustment = pointAdjustment;
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/members/internal-uuid/profile", expect.objectContaining({ heightCm: null, weightKg: null, mobile: "", email: "" }));
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.success).toHaveBeenCalledWith("会员资料已保存");
    expect(h.sfc).not.toContain('<el-input-number v-model="form.heightCm"');
    expect(h.sfc).not.toContain('<el-input-number v-model="form.weightKg"');
  });

  it("validates typed measurements before saving, then submits numeric values", async () => {
    const h = harness(["SUPER_ADMIN"], "请求失败，请稍后重试");
    h.api.get.mockResolvedValueOnce({ data: { data: { ...member } } });
    await h.openEdit(member);
    h.form.value.heightCm = "0";
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.dialogVisible.value).toBe(true);
    expect(h.messages.error).toHaveBeenCalledWith("身高须在50至250之间");
    h.form.value.heightCm = "170";
    h.form.value.weightKg = "55.5";
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/members/internal-uuid/profile", expect.objectContaining({ heightCm: 170, weightKg: 55.5 }));
  });

  it("loads active promoter choices and saves the employee ID without forcing a password change", async () => {
    const h = harness();
    const employeeId = "00000000-0000-4000-8000-000000000456";
    h.api.get
      .mockResolvedValueOnce({
        data: {
          data: {
            id: member.id,
            memberNo: member.memberNo,
            nickname: member.nickname,
            status: "ACTIVE",
            mobile: "+8613812348888",
            mobileVerified: false,
            email: "member@example.invalid",
            emailVerified: false,
            referralEmployeeId: null,
            verificationVersion: member.verificationVersion,
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: employeeId,
              name: "Promoter B",
              referralCode: "TEAM-B",
              active: true,
            },
            {
              id: "00000000-0000-4000-8000-000000000999",
              name: "Inactive",
              referralCode: "OLD",
              active: false,
            },
          ],
        },
      });
    await h.openEdit(member);
    expect(h.memberReferralOptions.value).toEqual([expect.objectContaining({ id: employeeId, active: true })]);
    h.form.value.referralEmployeeId = employeeId;
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith(
      "/members/internal-uuid/profile",
      expect.objectContaining({
        referralEmployeeId: employeeId,
      }),
    );
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("adjusts member points from the editor with a reason and idempotency key", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          id: member.id,
          memberNo: member.memberNo,
          nickname: member.nickname,
          status: "ACTIVE",
          mobile: "+8613812348888",
          mobileVerified: false,
          email: "member@example.invalid",
          emailVerified: false,
          pointBalanceCents: 1200,
          verificationVersion: member.verificationVersion,
        },
      },
    });
    h.api.post.mockResolvedValueOnce({
      data: { data: { balanceCents: 1450, version: 2 } },
    });
    await h.openEdit(member);
    h.form.value.pointAdjustment = "2.50";
    h.form.value.pointAdjustmentReason = "客服补偿";
    await h.save();
    expect(h.confirm).toHaveBeenCalledWith(expect.stringContaining("增加 2.50 元"), "确认调整积分", expect.objectContaining({ confirmButtonText: "确认调整" }));
    expect(h.api.post).toHaveBeenCalledWith("/members/internal-uuid/points-adjustments", {
      deltaCents: 250,
      reason: "客服补偿",
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(h.messages.success).toHaveBeenCalledWith("会员资料与积分已保存");
  });

  it("submits a single admin-entered new password after the final safety confirmation", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          id: member.id,
          memberNo: member.memberNo,
          nickname: member.nickname,
          status: "ACTIVE",
          mobile: "+8613812348888",
          mobileVerified: false,
          email: "member@example.invalid",
          emailVerified: false,
          verificationVersion: member.verificationVersion,
        },
      },
    });
    await h.openEdit(member);
    h.form.value.newPassword = "Synthetic-new-password-2026";
    await h.save();
    expect(h.confirm).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("所有已登录设备都会退出"), "确认修改密码", expect.objectContaining({ confirmButtonText: "确认修改" }));
    expect(h.api.patch).toHaveBeenCalledWith("/members/internal-uuid/profile", expect.objectContaining({ newPassword: "Synthetic-new-password-2026" }));
    expect(h.api.patch.mock.calls[0][1]).not.toHaveProperty("confirmNewPassword");
    expect(h.messages.success).toHaveBeenCalledWith("会员资料和密码已保存，原登录已退出");
  });

  it("keeps the member editor open when the one-time new password is too short", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          id: member.id,
          memberNo: member.memberNo,
          nickname: member.nickname,
          status: "ACTIVE",
          mobile: "+8613812348888",
          mobileVerified: false,
          email: "member@example.invalid",
          emailVerified: false,
          verificationVersion: member.verificationVersion,
        },
      },
    });
    await h.openEdit(member);
    h.form.value.newPassword = "short";
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalledOnce();
    expect(h.dialogVisible.value).toBe(true);
  });

  it("keeps the member editor open and writes nothing when manual verification confirmation is cancelled", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: {
        data: {
          id: member.id,
          memberNo: member.memberNo,
          nickname: member.nickname,
          status: "ACTIVE",
          mobile: "+8613812348888",
          mobileVerified: false,
          email: "",
          emailVerified: false,
          verificationVersion: member.verificationVersion,
        },
      },
    });
    await h.openEdit(member);
    h.form.value.mobileVerified = true;
    h.confirm.mockRejectedValueOnce("cancel");
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.dialogVisible.value).toBe(true);
    expect(h.messages.error).not.toHaveBeenCalled();
  });

  it("does not let a slow previous search replace newer results", async () => {
    const h = harness();
    const first = deferred<any>();
    h.api.get.mockImplementationOnce(() => first.promise).mockResolvedValueOnce(envelope([member]));
    h.search.value = "old";
    const initial = h.searchMembers();
    h.search.value = "10001";
    await h.searchMembers();
    first.resolve(envelope([{ id: "stale-result" }]));
    await initial;
    expect(h.rows.value.map((row: any) => row.id)).toEqual([member.id]);
    expect(h.loading.value).toBe(false);
  });

  it("shows failed and malformed member reads as errors rather than a successful empty list", async () => {
    const h = harness();
    h.api.get.mockRejectedValueOnce(new Error("synthetic 503"));
    await h.load();
    expect(h.loadError.value).toContain("会员加载失败");
    expect(h.resourceMeta.value).toEqual({});
    h.api.get.mockResolvedValueOnce({ data: { data: {} } });
    await h.load();
    expect(h.loadError.value).toContain("会员列表响应不完整");
    await h.load();
    expect(h.loadError.value).toBe("");
    expect(h.resourceMeta.value.total).toBe(0);
  });

  it("ignores a failed old search after the latest search has loaded", async () => {
    const h = harness();
    const old = deferred<any>();
    h.api.get.mockImplementationOnce(() => old.promise);
    const initial = h.load();
    await h.load();
    old.reject(new Error("late failure"));
    await initial;
    expect(h.loadError.value).toBe("");
    expect(h.messages.error).not.toHaveBeenCalled();
  });

  it("uses the internal ID for health requests while showing the member number", async () => {
    const h = harness();
    h.api.get.mockResolvedValueOnce({
      data: { data: [{ metric: "sleep", count: 2 }] },
    });
    await h.viewHealth(member, false);
    expect(h.api.get).toHaveBeenCalledExactlyOnceWith("/members/internal-uuid/health-summary", { params: {} });
    expect(h.dialogVisible.value).toBe(true);
    expect(h.dialogTitle.value).toContain("10001");
    expect(h.dialogTitle.value).not.toContain(member.id);
    expect(h.detailRows.value).toEqual([{ metric: "sleep", count: 2 }]);
  });

  it("clears member page state on navigation and prevents a late health dialog from reopening", async () => {
    const h = harness();
    const health = deferred<any>();
    h.api.get.mockImplementationOnce(() => health.promise);
    h.rows.value = [member];
    h.search.value = "old";
    h.currentPage.value = 7;
    const pending = h.viewHealth(member, false);
    h.route.params.resource = "articles";
    h.resetResourceView();
    health.resolve({ data: { data: [{ metric: "private-health" }] } });
    await pending;
    expect(h.rows.value).toEqual([]);
    expect(h.search.value).toBe("");
    expect(h.currentPage.value).toBe(1);
    expect(h.dialogVisible.value).toBe(false);
    expect(h.detailRows.value).toEqual([]);
  });

  it("invalidates a pending raw-health confirmation on navigation", async () => {
    const h = harness(["HEALTH_AUDITOR"]);
    const reason = deferred<any>();
    h.prompt.mockImplementationOnce(() => reason.promise);
    const pending = h.viewHealth(member, true);
    h.route.params.resource = "articles";
    h.resetResourceView();
    reason.resolve({ value: "合成会员反馈核对" });
    await pending;
    expect(h.api.get).not.toHaveBeenCalled();
    expect(h.dialogVisible.value).toBe(false);
  });

  it("keeps raw-health permission checks and audit reasons", async () => {
    const h = harness(["HEALTH_AUDITOR"]);
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.viewHealth(member, true);
    expect(h.api.get).toHaveBeenCalledExactlyOnceWith("/members/internal-uuid/health-records", { params: { reason: "合成会员反馈核对" } });
    const readonly = harness(["READ_ONLY"]);
    await readonly.viewHealth(member, true);
    expect(readonly.api.get).not.toHaveBeenCalled();
    expect(readonly.prompt).not.toHaveBeenCalled();
  });

  it.each([["SUPER_ADMIN"], ["HEALTH_AUDITOR", "SUPER_ADMIN"]])("lets a super administrator read raw health without a reason prompt (%j)", async (...roles) => {
    const h = harness(roles);
    h.api.get.mockResolvedValueOnce({
      data: { data: [{ metric: "sleep" }] },
    });
    await h.viewHealth(member, true);
    expect(h.prompt).not.toHaveBeenCalled();
    expect(h.api.get).toHaveBeenCalledExactlyOnceWith("/members/internal-uuid/health-records", { params: {} });
    expect(h.dialogVisible.value).toBe(true);
    expect(h.detailRows.value).toEqual([{ metric: "sleep" }]);
  });

  it.each([false, true])("invalidates pending health reads on unmount (raw=%s)", async (raw) => {
    const h = harness();
    const health = deferred<any>();
    h.api.get.mockImplementationOnce(() => health.promise);
    const pending = h.viewHealth(member, raw);
    h.onBeforeUnmount.mock.calls[0][0]();
    health.resolve({ data: { data: [{ metric: "sleep" }] } });
    await pending;
    expect(h.dialogVisible.value).toBe(false);
    expect(h.detailRows.value).toEqual([]);
  });
});

describe("product-scoped legal document admin", () => {
  it("shows app and review status columns and defaults new documents to an unpublished Health draft", async () => {
    const h = harness();
    h.route.params.resource = "legal-documents";
    expect(h.columns.value).toEqual(["legalProduct", "documentType", "locale", "version", "reviewed", "active", "publishedAt"]);
    await h.openCreate();
    expect(h.form.value).toMatchObject({ legalProduct: "saydian-global", documentType: "user_agreement", active: false, reviewed: false });
    expect(h.sfc).toContain("各 App 的协议独立保存、独立调用");
    expect(h.sfc).toContain("已审核版本不可原地修改");
  });

  it("opens Say Ring rows as Say Ring records and saves only their own document type", async () => {
    const h = harness();
    h.route.params.resource = "legal-documents";
    await h.openEdit({
      id: "ring-privacy-v1",
      documentType: "say_ring_privacy_policy",
      locale: "en",
      version: "ring-v1",
      title: "Ring privacy",
      contentHtml: "<p>Ring-specific terms</p>",
      reviewed: true,
      active: false,
    });
    expect(h.form.value.legalProduct).toBe("say-ring");
    expect(h.payloadForResource("legal-documents", h.form.value)).toMatchObject({
      documentType: "say_ring_privacy_policy",
      locale: "en",
      version: "ring-v1",
    });
    expect(h.payloadForResource("legal-documents", h.form.value)).not.toHaveProperty("legalProduct");
    expect(h.sfc).toContain(":disabled=\"Boolean(form._reviewedSnapshot)\"");
  });

  it("publishes a reviewed Say Ring document only after explicit confirmation", async () => {
    const h = harness();
    h.route.params.resource = "legal-documents";
    await h.openCreate();
    h.form.value = {
      ...h.form.value,
      legalProduct: "say-ring",
      documentType: "say_ring_privacy_policy",
      locale: "en",
      version: "ring-v2",
      title: "Ring privacy",
      contentHtml: "<p>Ring-only policy</p>",
      reviewed: true,
      active: true,
    };

    await h.save();

    expect(h.confirm).toHaveBeenCalledWith(expect.stringContaining("只有此 App 会读取该文档"), "确认发布法律文档", expect.any(Object));
    expect(h.api.post).toHaveBeenCalledWith("/legal-documents", {
      documentType: "say_ring_privacy_policy",
      locale: "en",
      version: "ring-v2",
      title: "Ring privacy",
      contentHtml: "<p>Ring-only policy</p>",
      active: true,
      reviewed: true,
    });
  });
});

describe("frontend app content classification", () => {
  it("defaults new articles to shared content and submits an explicit app scope", async () => {
    const h = harness();
    h.route.params.resource = "articles";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.openCreate();
    expect(h.form.value.product).toBe("shared");
    h.form.value.product = "say-ring";
    h.form.value.title = "Ring help";
    h.form.value.contentHtml = "<p>Ring only</p>";
    expect(h.payloadForResource("articles", h.form.value)).toMatchObject({ product: "say-ring" });
    expect(h.columns.value[0]).toBe("product");
    expect(h.sfc).toContain("全部前端 App");
  });

  it("classifies support and update settings and filters rows by frontend app", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    h.rows.value = await h.withDownloadSetting([]);
    expect(h.rowProducts(h.rows.value[0])).toEqual(["saydian-global", "say-ring"]);
    h.appProductFilter.value = "saidian";
    expect(h.visibleRows.value.map((row: any) => row.key)).toEqual(["app_update"]);
    h.appProductFilter.value = "say-ring";
    expect(h.visibleRows.value.map((row: any) => row.key)).toEqual(["global_support", "say_ring_app_update", "say_ring_app_display", "say_ring_map"]);
    const group = h.visibleRows.value.find((row: any) => row._sayRingGroup);
    expect(group.name).toBe("Say Ring 功能设置");
    expect(group._sayRingSettings).toHaveLength(4);
    await h.openEdit(group);
    expect(h.dialogTitle.value).toBe("Say Ring 功能设置");
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
  });
});

describe("international settings first configuration", () => {
  it("shows unconfigured editable entries from an empty database without writing anything", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.load();
    expect(h.rows.value.map((row: any) => row.key)).toEqual(["global_support", "app_update", "global_app_update", "say_ring_app_update", "cn_app_update", "say_ring_app_display", "say_ring_ios_health_display", "say_ring_ios_module_display", "say_ring_u19_health", "cn_app_display", "cn_health_display", "cn_module_display", "say_ring_map"]);
    expect(h.rows.value.filter((row: any) => !["say_ring_app_display", "cn_app_display"].includes(row.key)).every((row: any) => row.configuration === "未配置" && row.public === false && row.updatedAt === null)).toBe(true);
    expect(h.columns.value).toEqual(["appScope", "name", "configuration", "public", "updatedAt"]);
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.api.post).not.toHaveBeenCalled();
    await h.openEdit(h.rows.value[0]);
    expect(h.form.value.supportEditor).toEqual({
      enabled: false,
      phone: "",
      officialAccount: "",
      serviceHours: "",
      message: "",
    });
    expect(h.form.value.public).toBe(false);
  });

  it("repairs the legacy numeric support field through the dedicated editor", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    const rows = await h.withDownloadSetting([
      {
        key: "global_support",
        public: true,
        value: { configured: 13600136000 },
        updatedAt: "2026-09-30T00:00:00Z",
      },
    ]);
    expect(rows[0].configuration).toBe("客服已启用");
    await h.openEdit(rows[0]);
    expect(h.form.value.supportEditor).toEqual({
      enabled: true,
      phone: "13600136000",
      officialAccount: "",
      serviceHours: "",
      message: "",
    });
    h.form.value.supportEditor.officialAccount = "赛电";
    h.form.value.supportEditor.serviceHours = "工作日 09:00-18:00";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.save();
    expect(h.api.patch).toHaveBeenCalledExactlyOnceWith("/settings/global_support", {
      value: {
        configured: true,
        phone: "13600136000",
        officialAccount: "赛电",
        serviceHours: "工作日 09:00-18:00",
      },
      public: true,
    });
    expect(h.sfc).toContain('label="客服电话"');
    expect(h.sfc).toContain('label="微信公众号"');
  });

  it("opens an unpublished blank update draft and cannot submit it without real release details", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    const rows = await h.withDownloadSetting([]);
    await h.openEdit(rows[1]);
    expect(h.dialogVisible.value).toBe(true);
    expect(h.form.value._unconfigured).toBe(true);
    expect(h.form.value.public).toBe(false);
    expect(h.form.value.downloadEditor.publishedAt).toBe("");
    expect(h.form.value.downloadEditor.releases.android).toMatchObject({
      status: "coming_soon",
      versionName: "",
      url: "",
      buildNumber: undefined,
    });
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalled();
  });

  it("keeps configured values unchanged and only fills truly missing entries", async () => {
    const h = harness();
    const existing = {
      key: "global_support",
      public: true,
      value: { configured: true, officialAccount: "赛电" },
      updatedAt: "2026-09-10T00:00:00Z",
    };
    const rows = await h.withDownloadSetting([existing]);
    expect(rows[0]).toMatchObject(existing);
    expect(rows[0]._unconfigured).toBeUndefined();
    expect(rows[0].configuration).toBe("客服已启用");
    expect(rows[1]._unconfigured).toBe(true);
    expect(h.api.patch).not.toHaveBeenCalled();
  });
});

describe("Say Ring AI display setting", () => {
  it("defaults to visible and opening or cancelling the editor does not persist a setting", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.load();
    const row = h.rows.value.find((item: any) => item.key === "say_ring_app_display");
    expect(row).toMatchObject({
      name: "Say Ring 显示设置",
      configuration: "AI已显示（默认）",
      value: { hideAi: false },
      _unconfigured: true,
    });
    await h.openEdit(row);
    expect(h.form.value.hideAi).toBe(false);
    h.form.value.hideAi = true;
    h.dialogVisible.value = false;
    await h.openEdit(row);
    expect(h.form.value.hideAi).toBe(false);
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.sfc).toContain('label="隐藏 AI 内容"');
    expect(h.sfc).toContain('v-if="!isAppDisplaySetting(form.key) && ![\'say_ring_ios_health_display\', \'say_ring_ios_module_display\'].includes(form.key)" label="公开"');
  });

  it("preserves an independent enabled sleep report setting while hiding other AI", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    const initialRows = await h.withDownloadSetting([{ key: "say_ring_app_display", public: true, value: { hideAi: true, sleepAiEnabled: true } }]);
    await h.openEdit(initialRows.find((item: any) => item.key === "say_ring_app_display"));
    expect(h.form.value.sleepAiEnabled).toBe(true);
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.save();
    expect(h.api.patch).toHaveBeenCalledExactlyOnceWith("/settings/say_ring_app_display", { value: { hideAi: true, sleepAiEnabled: true }, public: true });
  });

  it.each([true, false])("saves hideAi=%s as a public boolean and reopens the persisted value", async (hideAi) => {
    const h = harness();
    h.route.params.resource = "settings";
    const initialRows = await h.withDownloadSetting([]);
    await h.openEdit(initialRows.find((item: any) => item.key === "say_ring_app_display"));
    h.form.value.hideAi = hideAi;
    h.form.value.public = false;
    // Old generic JSON draft fields must not be sent from the dedicated switch editor.
    h.form.value.valueText = '{"hideAi":"false","unrelated":"discard"}';
    const savedRow = {
      key: "say_ring_app_display",
      public: true,
      value: { hideAi },
      updatedAt: "2026-09-29T12:00:00Z",
    };
    h.api.get.mockResolvedValueOnce({ data: { data: [savedRow] } });
    await h.save();
    expect(h.api.patch).toHaveBeenCalledExactlyOnceWith("/settings/say_ring_app_display", { value: { hideAi, sleepAiEnabled: false }, public: true });
    expect(h.dialogVisible.value).toBe(false);
    const row = h.rows.value.find((item: any) => item.key === "say_ring_app_display");
    expect(row.configuration).toBe(hideAi ? "AI已隐藏" : "AI已显示");
    await h.openEdit(row);
    expect(h.form.value.hideAi).toBe(hideAi);
    expect(h.api.patch).toHaveBeenCalledTimes(1);
  });

  it("keeps the edited switch and error visible if save fails", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    const initialRows = await h.withDownloadSetting([]);
    await h.openEdit(initialRows.find((item: any) => item.key === "say_ring_app_display"));
    h.form.value.hideAi = true;
    h.api.patch.mockRejectedValueOnce(new Error("synthetic save failure"));
    await h.save();
    expect(h.dialogVisible.value).toBe(true);
    expect(h.form.value.hideAi).toBe(true);
    expect(h.messages.error).toHaveBeenCalled();
    expect(h.messages.success).not.toHaveBeenCalled();
  });
});

const contentCategories = [
  {
    id: "root-uuid",
    categoryNo: "1",
    name: "健康",
    parentId: null,
    locale: "en",
    enabled: true,
    sort: 0,
  },
  {
    id: "grandchild-uuid",
    categoryNo: "3",
    name: "步行",
    parentId: "child-uuid",
    locale: "en",
    enabled: true,
    sort: 0,
  },
  {
    id: "child-uuid",
    categoryNo: "2",
    name: "运动",
    parentId: "root-uuid",
    locale: "en",
    enabled: true,
    sort: 0,
  },
  {
    id: "disabled-uuid",
    categoryNo: "4",
    name: "旧分类",
    parentId: null,
    locale: "en",
    enabled: false,
    sort: 0,
  },
  {
    id: "other-uuid",
    categoryNo: "5",
    name: "科普",
    parentId: null,
    locale: "en",
    enabled: true,
    sort: 0,
  },
];

describe("content category number and association editor", () => {
  it.each(["articles", "article-categories"])("defaults new %s to Chinese and filters associations when changing language", async resource => {
    const h = harness();
    h.route.params.resource = resource;
    h.api.get.mockResolvedValueOnce({ data: { data: [...contentCategories, { id: "chinese", name: "中文", locale: "zh-Hans", enabled: true }] } });
    await h.openCreate();
    expect(h.form.value.locale).toBe("zh-Hans");
    expect(h.columns.value).toContain("locale");
    expect(h.selectableArticleCategories.value.map((item: any) => item.id)).toEqual(["chinese"]);
    const relation = resource === "articles" ? "categoryId" : "parentId";
    h.form.value[relation] = "chinese";
    h.changeContentLocale("en");
    expect(h.form.value[relation]).toBeNull();
    expect(h.selectableArticleCategories.value).toHaveLength(5);
    h.form.value[relation] = "root-uuid";
    h.changeContentLocale("en");
    expect(h.form.value[relation]).toBe("root-uuid");
    h.form.value[relation] = "chinese";
    await h.save();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalledWith(expect.stringContaining("同语言"));
    expect(h.sfc).toContain('@change="changeContentLocale"');
  });

  it.each(["en", "zh-Hans", "zh-Hant", null])("retains existing article locale %s without resetting it in edit payloads", async locale => {
    const h = harness();
    h.route.params.resource = "articles";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.openEdit({ id: "existing", title: "Fixture", contentHtml: "<p>Fixture</p>", locale });
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/articles/existing", expect.objectContaining({ locale }));
  });

  it("shows fixed readable category columns without exposing UUID or legacy fields", () => {
    const h = harness();
    h.route.params.resource = "article-categories";
    expect(h.columns.value).toEqual(["categoryNo", "name", "locale", "sort", "enabled"]);
    h.rows.value = [{ ...contentCategories[0], legacyId: "old" }];
    expect(h.columns.value).not.toContain("id");
    expect(h.columns.value).not.toContain("legacyId");
    expect(h.articleCategoryLabel(contentCategories[0])).toBe("健康（编号 1）");
    expect(h.articleCategoryLabel(contentCategories[3])).toContain("已停用");
  });

  it("loads fresh categories each time create or edit opens and uses safe creation defaults", async () => {
    const h = harness();
    h.route.params.resource = "article-categories";
    h.api.get
      .mockResolvedValueOnce({ data: { data: contentCategories } })
      .mockResolvedValueOnce({ data: { data: [] } })
      .mockResolvedValueOnce({ data: { data: contentCategories } });
    await h.openCreate();
    expect(h.form.value).toMatchObject({
      enabled: true,
      sort: 0,
      parentId: null,
    });
    expect(h.articleCategoryOptions.value).toHaveLength(5);
    await h.openCreate();
    expect(h.articleCategoryOptions.value).toEqual([]);
    h.route.params.resource = "articles";
    h.resetResourceView();
    await h.openCreate();
    expect(h.form.value).toMatchObject({ status: "DRAFT", categoryId: null });
    expect(h.api.get).toHaveBeenCalledTimes(3);
    expect(h.api.get.mock.calls.every((call: unknown[]) => call[0] === "/article-categories")).toBe(true);
  });

  it("does not open or save a content form when categories fail to load or are malformed", async () => {
    const h = harness();
    h.route.params.resource = "articles";
    h.api.get.mockRejectedValueOnce(new Error("category list unavailable"));
    await h.openEdit({ id: "article-uuid", categoryId: "disabled-uuid" });
    await h.save();
    expect(h.dialogVisible.value).toBe(false);
    expect(h.articleCategoriesReady.value).toBe(false);
    expect(h.api.patch).not.toHaveBeenCalled();
    expect(h.api.post).not.toHaveBeenCalled();
    h.api.get.mockResolvedValueOnce({
      data: { data: { items: contentCategories } },
    });
    await h.openCreate();
    expect(h.dialogVisible.value).toBe(false);
    expect(h.messages.error.mock.calls.some((call: unknown[]) => String(call[0]).includes("分类数据不完整"))).toBe(true);
  });

  it("excludes self and all known descendants from parent options and rejects forced cycles", async () => {
    const h = harness();
    h.route.params.resource = "article-categories";
    h.api.get.mockResolvedValueOnce({ data: { data: contentCategories } });
    await h.openEdit(contentCategories[0]);
    expect(h.selectableArticleCategories.value.map((item: any) => item.id)).toEqual(["disabled-uuid", "other-uuid"]);
    h.form.value.parentId = "grandchild-uuid";
    await h.save();
    expect(h.api.patch).not.toHaveBeenCalled();
    h.form.value.parentId = "root-uuid";
    expect(h.articleCategorySelectionValid()).toBe(false);
    h.form.value.parentId = "other-uuid";
    expect(h.articleCategorySelectionValid()).toBe(true);
    h.form.value.parentId = "";
    expect(h.articleCategorySelectionValid()).toBe(true);
  });

  it("preserves an existing disabled article association while preventing new disabled selections", async () => {
    const h = harness();
    h.route.params.resource = "articles";
    h.api.get.mockResolvedValueOnce({ data: { data: contentCategories } });
    await h.openEdit({
      id: "article-uuid",
      categoryId: "disabled-uuid",
      title: "A",
      contentHtml: "<p>B</p>",
      status: "DRAFT",
      locale: "en",
    });
    expect(h.form.value.categoryId).toBe("disabled-uuid");
    expect(h.articleCategorySelectionValid()).toBe(true);
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/articles/article-uuid", {
      categoryId: "disabled-uuid",
      title: "A",
      contentHtml: "<p>B</p>",
      status: "DRAFT",
      locale: "en",
    });
    h.api.get.mockResolvedValueOnce({ data: { data: contentCategories } });
    await h.openCreate();
    h.form.value.categoryId = "disabled-uuid";
    expect(h.articleCategorySelectionValid()).toBe(false);
  });

  it("preserves disabled parents and uses explicit write fields with nullable cleared relationships", async () => {
    const h = harness();
    h.route.params.resource = "article-categories";
    h.api.get.mockResolvedValueOnce({ data: { data: contentCategories } });
    await h.openEdit({
      id: "other-uuid",
      categoryNo: "5",
      legacyId: "legacy-hidden",
      name: "科普",
      parentId: "disabled-uuid",
      enabled: true,
      sort: 0,
      locale: "en",
      createdAt: "old",
      derived: "not-a-write-field",
    });
    expect(h.articleCategorySelectionValid()).toBe(true);
    h.form.value.parentId = "";
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/article-categories/other-uuid", {
      name: "科普",
      parentId: null,
      enabled: true,
      sort: 0,
      locale: "en",
    });
    expect(
      h.payloadForResource("articles", {
        id: "secret-id",
        categoryNo: "6",
        category: { id: "x" },
        categoryId: "",
        title: "title",
        locale: "en",
        publishedAt: "2026-09-10T00:00:00Z",
        legacyId: "old",
      }),
    ).toEqual({
      categoryId: null,
      title: "title",
      locale: "en",
      publishedAt: "2026-09-10T00:00:00Z",
    });
  });

  it("does not reopen a form after navigation or replace the latest edit with a slow earlier click", async () => {
    const h = harness();
    h.route.params.resource = "articles";
    const old = deferred<any>();
    h.api.get.mockImplementationOnce(() => old.promise);
    const pending = h.openEdit({
      id: "first-article",
      categoryId: "root-uuid",
    });
    h.route.params.resource = "devices";
    h.resetResourceView();
    old.resolve({ data: { data: contentCategories } });
    await pending;
    expect(h.dialogVisible.value).toBe(false);
    expect(h.articleCategoriesReady.value).toBe(false);
    h.route.params.resource = "articles";
    const first = deferred<any>();
    h.api.get.mockImplementationOnce(() => first.promise).mockResolvedValueOnce({ data: { data: contentCategories } });
    const earlier = h.openEdit({ id: "first-article" });
    await h.openEdit({ id: "second-article", categoryId: "other-uuid" });
    first.resolve({ data: { data: [] } });
    await earlier;
    expect(h.form.value.id).toBe("second-article");
    expect(h.form.value.categoryId).toBe("other-uuid");
    expect(h.articleCategoryOptions.value).toHaveLength(5);
  });
});

describe("administrator commerce and service editor improvements", () => {
  it("changes only the selected ERP SKU sale gate and can re-enable it", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValue({ data: { data: [] } });
    await h.openEdit({ id: "p", source: "ERP", skus: [
      { id: "enabled", enabled: true, stock: 0, updatedAt: "2026-12-14T00:00:00Z" },
      { id: "disabled", enabled: false, stock: 3, updatedAt: "2026-12-14T00:00:00Z" },
    ] });
    expect(h.payloadForResource("commerce-products", h.form.value)).not.toHaveProperty("skuDetails");
    h.form.value.skus[0].enabled = false;
    expect(h.payloadForResource("commerce-products", h.form.value).skuDetails).toEqual([
      { id: "enabled", updatedAt: "2026-12-14T00:00:00Z", enabled: false },
    ]);
    h.form.value.skus[0].enabled = true;
    h.form.value.skus[1].enabled = true;
    expect(h.payloadForResource("commerce-products", h.form.value).skuDetails).toEqual([
      { id: "disabled", updatedAt: "2026-12-14T00:00:00Z", enabled: true },
    ]);
  });
  it("offers product, gallery and SKU uploads and sends only changed ERP SKU images", () => {
    const h = harness();
    const payload = h.payloadForResource("commerce-products", {
      id: "product-1",
      source: "ERP",
      displayName: "Watch",
      galleryText: "",
      tagsText: "",
      skus: [{ id: "sku-1", updatedAt: "2026-10-06T04:00:00.000Z", image: "https://cdn.example.invalid/new.png", _originalImage: "" }],
    });
    expect(payload.skuDetails).toEqual([{ id: "sku-1", updatedAt: "2026-10-06T04:00:00.000Z", image: "https://cdn.example.invalid/new.png" }]);
    expect(h.sfc).toContain('v-model="form.coverImage" upload-url="/commerce-images"');
    expect(h.sfc).toContain('v-model="scope.row.image" upload-url="/commerce-images" compact');
    h.form.value.galleryText = "https://cdn.example.invalid/one.png";
    h.appendProductGalleryImage("https://cdn.example.invalid/two.png");
    expect(h.form.value.galleryText).toContain("two.png");
  });

  it("edits ERP specification names from the product form without resubmitting price, stock or unchanged images", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValue({ data: { data: [] } });
    await h.openEdit({
      id: "product-1", source: "ERP",
      skus: [
        { id: "sku-1", erpSkuId: "sd-watch-w9p-black", specification: "圆形；黑色", image: "https://cdn.example.invalid/black.png", updatedAt: "2026-10-19T00:00:00.000Z", salePriceCents: 189800, stock: 5 },
        { id: "sku-2", specification: "棕色", updatedAt: "2026-10-19T00:00:00.000Z" },
      ],
    });
    expect(h.payloadForResource("commerce-products", h.form.value)).not.toHaveProperty("skuDetails");
    h.form.value.skus[0].specification = " 黑色真皮表带；4G插卡版 ";
    const payload = h.payloadForResource("commerce-products", h.form.value);
    expect(payload.skuDetails).toEqual([{ id: "sku-1", updatedAt: "2026-10-19T00:00:00.000Z", specification: "黑色真皮表带；4G插卡版" }]);
    expect(payload).not.toHaveProperty("skus");
    expect(h.form.value.skus[0].erpSkuId).toBe("sd-watch-w9p-black");
  });

  it("requires an ERP SKU, imports live ERP product data and edits the imported draft", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    h.api.post.mockResolvedValueOnce({
      data: {
        data: {
          id: "erp-product-1",
          source: "ERP",
          erpItemId: "ERP-ITEM-1",
          name: "ERP 智能手表",
          displayName: "商城智能手表",
          gallery: ["https://cdn.example.invalid/1.png"],
          tags: ["健康"],
          skus: [
            {
              id: "erp-sku-1",
              erpSkuId: "ERP-SKU-001",
              specification: "黑色",
              stock: 9,
            },
          ],
          status: "DRAFT",
          erpLookup: {
            requestedSku: "ERP-SKU-001",
            product: { sku_id: "ERP-SKU-001", brand: "SAYDIAN" },
            inventory: { sku_id: "ERP-SKU-001", qty: 9 },
          },
        },
      },
    });
    await h.openCreate();
    expect(h.form.value).toMatchObject({
      source: "ERP",
      _erpLookupPending: true,
      _erpLookupSku: "",
    });
    await h.save();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalledWith("请先填写 SKU 并获取 ERP 商品资料");

    h.form.value._erpLookupSku = " ERP-SKU-001 ";
    await h.loadCommerceProductBySku();
    expect(h.api.post).toHaveBeenLastCalledWith("/commerce-products/erp-import", { sku: "ERP-SKU-001" });
    expect(h.form.value).toMatchObject({
      id: "erp-product-1",
      name: "ERP 智能手表",
      _erpLookupSku: "ERP-SKU-001",
      _erpLookupPending: false,
      galleryText: "https://cdn.example.invalid/1.png",
      tagsText: "健康",
    });
    expect(h.form.value._erpSnapshotText).toContain('"qty": 9');
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith(
      "/commerce-products/erp-product-1",
      expect.objectContaining({
        displayName: "商城智能手表",
        gallery: ["https://cdn.example.invalid/1.png"],
        tags: ["健康"],
      }),
    );
    expect(h.api.post).toHaveBeenCalledTimes(1);
  });

  it("allows zero-stock ERP import to proceed to editing and shows the fallback count", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValue({ data: { data: [] } });
    await h.openCreate();
    h.form.value._erpLookupSku = "ERP-ZERO";
    h.api.post.mockResolvedValueOnce({ data: { data: { id: "zero-product", source: "ERP", name: "Zero", skus: [{ id: "zero-sku", stock: 0 }], erpLookup: { zeroStockSkuIds: ["ERP-ZERO"] } } } });
    await h.loadCommerceProductBySku();
    expect(h.form.value).toMatchObject({ id: "zero-product", _erpLookupPending: false, _zeroStockSkuCount: 1, skus: [{ stock: 0 }] });
    expect(h.erpLookupError.value).toBe("");
    expect(h.sfc).toContain("商城库存已记为 0");
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/commerce-products/zero-product", expect.any(Object));
  });

  it("keeps ERP lookup failures visible inside the product dialog", async () => {
    const h = harness(["SUPER_ADMIN"], "聚水潭未找到 SKU：sd-watch-w8");
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValueOnce({ data: { data: [] } });
    await h.openCreate();
    expect(h.erpLookupError.value).toBe("");

    h.form.value._erpLookupSku = "sd-watch-w8";
    h.api.post.mockRejectedValueOnce(new Error("provider rejected the SKU"));
    await h.loadCommerceProductBySku();

    expect(h.form.value._erpLookupPending).toBe(true);
    expect(h.erpLookupError.value).toBe("聚水潭未找到 SKU：sd-watch-w8。请在聚水潭确认完整 SKU 编码后重试。");
    expect(h.messages.error).toHaveBeenLastCalledWith("聚水潭未找到 SKU：sd-watch-w8。请在聚水潭确认完整 SKU 编码后重试。");
    expect(h.sfc).toContain('v-if="erpLookupError"');
    expect(h.sfc).toContain(':title="erpLookupError"');
    expect(h.sfc).toContain("@input=\"erpLookupError = ''\"");
  });

  it("confirms and deletes a product before refreshing the list", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValueOnce(envelope([], 0));

    await h.deleteCommerceProduct({ id: "product-1", displayName: "测试手表" });

    expect(h.confirm).toHaveBeenCalledWith(expect.stringContaining("测试手表"), "删除商品", expect.objectContaining({ confirmButtonText: "确认删除" }));
    expect(h.api.delete).toHaveBeenCalledWith("/commerce-products/product-1");
    expect(h.messages.success).toHaveBeenCalledWith("商品已删除");
    expect(h.api.get).toHaveBeenCalledWith("/commerce-products", { params: { page: 1, pageSize: 10, categoryId: "" } });
    expect(h.sfc).toContain('@delete-product="deleteCommerceProduct"');
  });

  it("opens a new coupon with a valid 30-day period and blocks missing dates before the API call", async () => {
    const h = harness();
    h.route.params.resource = "commerce-coupons";
    await h.openCreate();
    const from = new Date(h.form.value.validFrom).getTime();
    const until = new Date(h.form.value.validUntil).getTime();
    expect(Number.isFinite(from)).toBe(true);
    expect(until - from).toBeGreaterThanOrEqual(29 * 24 * 60 * 60 * 1000);
    h.form.value.name = "测试满减券";
    h.form.value.validUntil = "";
    await h.save();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalledOnce();
    expect(() => h.validateCouponPeriod(h.form.value)).toThrow("请选择优惠券的生效时间和失效时间");
    expect(h.dialogVisible.value).toBe(true);
  });

  it("opens member feedback, trims the reply and refreshes after saving", async () => {
    const h = harness(["CUSTOMER_SERVICE"]);
    h.route.params.resource = "feedback";
    h.openFeedback({
      id: "feedback-1",
      memberNo: "10008",
      content: "测试订单问题",
      status: "OPEN",
    });
    expect(h.feedbackVisible.value).toBe(true);
    h.feedbackForm.value.replyContent = " 已为您核对订单，请重试 ";
    h.feedbackForm.value.status = "RESOLVED";
    await h.saveFeedback();
    expect(h.api.patch).toHaveBeenCalledWith("/feedback/feedback-1", {
      status: "RESOLVED",
      replyContent: "已为您核对订单，请重试",
    });
    expect(h.api.get).toHaveBeenCalledWith("/feedback", { params: {} });
    expect(h.messages.success).toHaveBeenCalledWith("回复已保存，会员可在 App 通知中心和客服中心查看");
    expect(h.feedbackVisible.value).toBe(false);
  });

  it("opens the dedicated health-report viewer and wires article and legal bodies to the rich editor", () => {
    const h = harness();
    h.route.params.resource = "health-reports";
    h.openHealthReport({ id: "report-1", memberNo: "10008" });
    expect(h.healthReportVisible.value).toBe(true);
    expect(h.healthReportRow.value).toMatchObject({ id: "report-1" });
    const sfc = readFileSync(new URL("./views/ResourceView.vue", import.meta.url), "utf8");
    expect(sfc).toContain('<ContentImageField v-model="form.coverUrl"');
    expect(sfc.match(/<RichTextEditor v-model="form\.contentHtml"/g)).toHaveLength(2);
    expect(sfc).toContain("保存后发送 App 站内通知，会员也可在客服中心查看回复");
  });
});

describe("admin account editor validation", () => {
  it("shows the actual password rule and rejects a short initial password before requesting creation", async () => {
    const h = harness(["SUPER_ADMIN"], "请求失败，请稍后重试");
    h.route.params.resource = "admin-users";
    await h.openCreate();
    Object.assign(h.form.value, { username: "support.test", displayName: "测试客服", password: "12345678" });
    await h.save();
    expect(h.api.post).not.toHaveBeenCalled();
    expect(h.messages.error).toHaveBeenCalledWith("初始密码至少需要12位");
    expect(h.dialogVisible.value).toBe(true);
    expect(h.sfc).toContain('placeholder="至少12位"');
  });
  it("trims account identifiers, includes selected roles/active and prevents a duplicate in-flight submission", async () => {
    const h = harness();
    h.route.params.resource = "admin-users";
    await h.openCreate();
    Object.assign(h.form.value, { username: " support.test ", displayName: " 测试客服 ", password: "synthetic-password-12", roles: ["CUSTOMER_SERVICE"], active: false });
    const pending = deferred<any>();
    h.api.post.mockImplementationOnce(() => pending.promise);
    const saving = h.save();
    await h.save();
    expect(h.api.post).toHaveBeenCalledOnce();
    expect(h.api.post).toHaveBeenCalledWith("/admin-users", { username: "support.test", displayName: "测试客服", password: "synthetic-password-12", roles: ["CUSTOMER_SERVICE"], active: false });
    pending.resolve({});
    await saving;
    expect(h.dialogVisible.value).toBe(false);
  });
});

describe("CN AI visibility editor", () => {
  it("publishes only the CN flag, leaving Ring independent", async () => {
    const h = harness();
    h.route.params.resource = "settings";
    const rows = await h.withDownloadSetting([]);
    const row = rows.find((item: any) => item.key === "cn_app_display");
    expect(row.name).toBe("赛电健康 AI 显示设置");
    await h.openEdit(row);
    h.form.value.hideAi = true;
    await h.save();
    expect(h.api.patch).toHaveBeenCalledWith("/settings/cn_app_display", {value:{hideAi:true,cardiovascularEnabled:false,cardiovascularAiEnabled:false,sleepAiEnabled:false},public:true});
  });
});


describe("mall product filter pagination", () => {
  it("combines product category with search/status and clears filters when leaving the resource", async () => {
    const h = harness();
    h.route.params.resource = "commerce-products";
    h.api.get.mockResolvedValue(envelope([], 45));
    await h.load();
    expect(h.api.get).toHaveBeenLastCalledWith("/commerce-products", { params: { page: 1, pageSize: 10, categoryId: "" } });
    await h.changeProductPagination(3, 10);
    expect(h.currentPage.value).toBe(3);
    h.search.value = "手表";
    await h.changeProductCategory("uncategorized");
    expect(h.currentPage.value).toBe(1);
    await h.changeProductPagination(5, 20);
    expect(h.api.get).toHaveBeenLastCalledWith("/commerce-products", { params: { search: "手表", page: 1, pageSize: 20, categoryId: "uncategorized" } });
    h.resetResourceView();
    expect(h.productCategoryId.value).toBe("");
    expect(h.productPageSize.value).toBe(10);
  });
});

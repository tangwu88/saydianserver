import { syncDiagnosticCategory, submitSyncDiagnostic, beginFirstConnectionDiagnostic } from "./sync-diagnostics";
import { sayRingU19HealthOrClosed, sayRingU19HealthSettingKey } from "./u19-health";
import { cnDisplaySections } from "./cn-display";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleInit,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { IntegrationState, Prisma } from "@prisma/client";
import { parseDownloadManifest, sayRingIosHealthDisplayOrClosed, sayRingIosHealthSettingKey } from "@saydian/app-contracts";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { gzipSync } from "node:zlib";
import { PrismaService } from "../common/prisma.service";
import { env, envBoolean } from "../common/environment";
import { isUuid, safeObject, sha256 } from "../common/crypto";
import { IntegrationSecretsService } from "../common/integration-secrets.service";
import { markIntegrationVerified } from "../common/integration-health";
import { sayRingIosModuleVisibility } from "../common/say-ring-module-visibility";

import { readCnDownloadSetting } from "@saydian/app-contracts";
import { parseGlobalDownloadManifest } from "./global-download-manifest";
import { PublicImageVariants, publicImageWidth } from "./public-image-variants";
import { normalizePublishedGlobalSupport } from "./global-support-config";
import { canAdminResource } from "@saydian/app-contracts";
import { validatePartnerCustomerImage } from "../partners/partner-customer-image";
import { AppPackageUploads, packageTarget, type StagedPackage } from "./app-package-uploads";
import { createReadStream } from "node:fs";
import { parseSportRoute, renderAmapSportRoute } from "./sport-route-map";
import {
  evidenceId,
  evidenceLimits,
  evidencePurpose,
  validateEvidenceImage,
} from "../commerce/commerce-evidence";
import {
  assertSayRingAvatarDirectory,
  isSayRingLocalAvatarKey,
  normalizeSayRingAvatar,
  readSayRingAvatar,
  removeSayRingAvatar,
  writeSayRingAvatar,
} from "./say-ring-avatar-store";

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

@Injectable()
export class SupportService implements OnModuleInit, OnModuleDestroy {
  private readonly publicImageVariants = new PublicImageVariants();
  readonly appPackageUploads = new AppPackageUploads((admin, file, platform, product, name) => this.uploadStagedAppPackage(admin, file, platform, product, name));
  constructor(
    private readonly prisma: PrismaService,
    private readonly integrationSecrets: IntegrationSecretsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (envBoolean("SAY_RING_LOCAL_AVATAR_WRITE_ENABLED"))
      await assertSayRingAvatarDirectory();
  }

  async onModuleDestroy(): Promise<void> { await this.appPackageUploads.destroy(); }

  async createFeedback(userId: string, input: unknown) {
    const body = safeObject(input);
    const category = String(body.category ?? "other").trim();
    if (category === syncDiagnosticCategory) throw new BadRequestException("请使用同步诊断入口");
    const content = String(body.content ?? "").trim();
    const contact = String(body.contact ?? "").trim();
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.map(String).slice(0, 6)
      : [];
    if (!content || content.length < 5 || content.length > 2000) {
      throw new BadRequestException("请填写5至2000字的问题说明");
    }
    if (contact.length > 100) throw new BadRequestException("联系方式过长");
    if (attachments.length) {
      const count = await this.prisma.fileObject.count({
        where: {
          id: { in: attachments },
          ownerUserId: userId,
          status: "ACTIVE",
        },
      });
      if (count !== attachments.length)
        throw new BadRequestException("反馈附件不正确");
    }
    const feedback = await this.prisma.feedback.create({
      data: {
        userId,
        category,
        content,
        contact: contact || null,
        attachments: attachments as Prisma.InputJsonValue,
      },
    });
    return { id: feedback.id, status: feedback.status.toLowerCase() };
  }

  async listFeedback(userId: string) {
    const rows = await this.prisma.feedback.findMany({
      where: { userId, category: { not: syncDiagnosticCategory } },
      select: {
        id: true,
        category: true,
        content: true,
        status: true,
        replyContent: true,
        repliedAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((row) => ({ ...row, status: row.status.toLowerCase() }));
  }

  beginFirstConnectionDiagnostics(userId: string, input: unknown) {
    return beginFirstConnectionDiagnostic(this.prisma, userId, input);
  }

  syncDiagnosticsConfig(product: string) {
    if (product !== "say-ring") throw new BadRequestException("诊断产品无效");
    return {
      schemaVersion: 1, acceptedSchemaVersions: [1, 2, 3], product: "say-ring", supported: true,
      automatic: false, firstConnectionOnly: true, maximumFirstConnectionReports: 1,
      automaticIntervalSeconds: 900, maximumReportsPerHour: 4, maximumStoredReports: 5,
    };
  }

  submitSyncDiagnostics(userId: string, input: unknown) {
    return submitSyncDiagnostic(this.prisma, userId, input);
  }

  async supportConfig() {
    // Read only the explicitly published support record; do not load private JSON.
    const setting = await this.prisma.appSetting.findFirst({
      where: {
        key: "global_support",
        public: true,
      },
      select: { value: true },
    });
    const unavailableMessage =
      "Support is temporarily unavailable. Please try again later.";
    return normalizePublishedGlobalSupport(setting?.value, unavailableMessage);
  }

  async cnReadOnlyHealth() {
    return (await cnDisplaySections(this.prisma)).readOnlyHealth;
  }

  async sayRingIosReadOnlyHealth() {
    const setting = await this.prisma.appSetting.findFirst({
      where: { key: sayRingIosHealthSettingKey, public: true }, select: { value: true },
    });
    return { ...sayRingIosHealthDisplayOrClosed(setting?.value), validForSeconds: 300 };
  }

  async sayRingU19Health() {
    const setting = await this.prisma.appSetting.findFirst({ where: { key: sayRingU19HealthSettingKey, public: true }, select: { value: true } });
    return sayRingU19HealthOrClosed(setting?.value);
  }

  async appDisplayConfig(productInput?: string, platformInput?: string) {
    if (productInput !== "say-ring" && productInput !== "saydian-app-cn") {
      throw new NotFoundException("应用显示设置不存在");
    }
    const setting = await this.prisma.appSetting.findFirst({
      where: {
        key:
          productInput === "saydian-app-cn"
            ? "cn_app_display"
            : "say_ring_app_display",
        public: true,
      },
      select: { value: true },
    });
    const value = setting ? safeObject(setting.value) : { hideAi: false };
    if (typeof value.hideAi !== "boolean") {
      throw new ServiceUnavailableException("应用显示设置暂时无法读取");
    }
    // Whitelist the public display flag instead of returning arbitrary JSON.
    return {
      product: productInput,
      hideAi: value.hideAi,
      ...(productInput === "saydian-app-cn" ? { ...(await cnDisplaySections(this.prisma)), sleepAiEnabled: value.sleepAiEnabled === true } : {}),
      ...(productInput === "say-ring" && ["ios", "android", "harmonyos"].includes(platformInput ?? "")
        ? { platform: platformInput, ...(platformInput === "ios" ? { readOnlyHealth: await this.sayRingIosReadOnlyHealth(), u19Health: await this.sayRingU19Health() } : {}), moduleVisibility: await sayRingIosModuleVisibility(this.prisma) }
        : {}),
      ...(productInput === "say-ring" &&
      typeof value.sleepAiEnabled === "boolean"
        ? { sleepAiEnabled: value.sleepAiEnabled }
        : {}),
    };
  }

  async sportMapConfig() {
    const setting = await this.prisma.appSetting.findFirst({
      where: { key: "say_ring_map", public: true },
      select: { value: true },
    });
    const value = safeObject(setting?.value);
    if (value.provider !== "amap" || value.enabled !== true) {
      return { provider: "amap", configured: false };
    }
    try {
      const secrets = await this.integrationSecrets.resolve("say_ring_amap", {
        webServiceKey: "SAY_RING_AMAP_WEB_SERVICE_KEY",
      });
      return { provider: "amap", configured: Boolean(secrets.webServiceKey) };
    } catch {
      return { provider: "amap", configured: false };
    }
  }

  async sportRouteMap(input: unknown) {
    const points = parseSportRoute(input);
    const config = await this.sportMapConfig();
    if (!config.configured)
      throw new ServiceUnavailableException("运动地图尚未配置");
    const secrets = await this.integrationSecrets.resolve("say_ring_amap", {
      webServiceKey: "SAY_RING_AMAP_WEB_SERVICE_KEY",
    });
    if (!secrets.webServiceKey)
      throw new ServiceUnavailableException("运动地图尚未配置");
    return renderAmapSportRoute(points, secrets.webServiceKey);
  }

  async appUpdateConfig(productInput?: string) {
    const product = String(productInput ?? "")
      .trim()
      .toLowerCase();
    let key = "app_update";
    let globalProduct: "saydian-global" | "say-ring" | "saydian-app-cn" = "saydian-global";
    if (product) {
      if (product === "saydian-global") {
        key = "global_app_update";
      } else if (product === "saydian-app-cn") {
        key = "cn_app_update"; globalProduct = "saydian-app-cn";
      } else if (product === "say-ring") {
        key = "say_ring_app_update";
        globalProduct = "say-ring";
      } else {
        throw new NotFoundException("暂未发布更新信息");
      }
    }
    const setting = await this.prisma.appSetting.findUnique({ where: { key } });
    if (!setting?.public) throw new NotFoundException("暂未发布更新信息");
    try {
      return product
        ? parseGlobalDownloadManifest(
            globalProduct === "saydian-app-cn" ? readCnDownloadSetting(setting.value) : setting.value,
            globalProduct,
          )
        : parseDownloadManifest(setting.value);
    } catch {
      throw new ServiceUnavailableException("下载信息暂时不可用");
    }
  }

  async uploadImage(
    userId: string,
    file: Express.Multer.File,
    purposeInput: string,
  ) {
    if (!file || !allowedImageTypes.has(file.mimetype)) {
      throw new BadRequestException("请选择 JPG、PNG 或 WebP 图片");
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new BadRequestException("图片大小不能超过10MB");
    }
    const purpose = ["avatar", "feedback", "ecg"].includes(purposeInput)
      ? purposeInput
      : "feedback";
    const digest = sha256(file.buffer);
    const extension =
      file.mimetype === "image/png"
        ? "png"
        : file.mimetype === "image/webp"
          ? "webp"
          : "jpg";
    const objectKey = `${purpose}/${userId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${extension}`;
    const storage = await this.storage();
    try {
      await storage.s3.send(
        new PutObjectCommand({
          Bucket: storage.bucket,
          Key: objectKey,
          Body: file.buffer,
          ContentType: file.mimetype,
          Metadata: { sha256: digest, purpose },
        }),
      );
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch {
      throw new ServiceUnavailableException("图片暂时无法上传，请稍后再试");
    }
    const stored = await this.prisma.fileObject.create({
      data: {
        ownerUserId: userId,
        objectKey,
        originalName: file.originalname.slice(0, 255),
        contentType: file.mimetype,
        byteSize: file.size,
        sha256: digest,
        purpose,
      },
    });
    const publicBase = env("PUBLIC_BASE_URL", "http://localhost:8080").replace(
      /\/$/,
      "",
    );
    return {
      id: stored.id,
      url: `${publicBase}/api/saydian-app/v2/files/${stored.id}`,
      sha256: digest,
      byteSize: file.size,
    };
  }

  async uploadSayRingAvatar(userId: string, file: Express.Multer.File) {
    if (!envBoolean("SAY_RING_LOCAL_AVATAR_WRITE_ENABLED"))
      return this.uploadImage(userId, file, "avatar");
    const avatar = await normalizeSayRingAvatar(file);
    const written = await writeSayRingAvatar(avatar.bytes, avatar.extension);
    let stored;
    try {
      stored = await this.prisma.fileObject.create({
        data: {
          ownerUserId: userId,
          objectKey: written.objectKey,
          originalName: String(file.originalname || "avatar").slice(0, 255),
          contentType: avatar.contentType,
          byteSize: avatar.bytes.length,
          sha256: avatar.sha256,
          purpose: "avatar",
        },
      });
    } catch (error) {
      // A connection can fail after the insert commits. Keep the bytes if the
      // row exists or its outcome cannot be checked; an orphan is recoverable.
      let definitelyNotStored = false;
      try {
        definitelyNotStored = !(await this.prisma.fileObject.findUnique({
          where: { objectKey: written.objectKey },
          select: { id: true },
        }));
      } catch {}
      if (definitelyNotStored) await removeSayRingAvatar(written.objectKey);
      throw error;
    }
    const publicBase = env("PUBLIC_BASE_URL", "http://localhost:8080").replace(
      /\/$/,
      "",
    );
    return {
      id: stored.id,
      url: `${publicBase}/api/saydian-app/v2/files/${stored.id}`,
      sha256: stored.sha256,
      byteSize: stored.byteSize,
    };
  }

  async uploadAdminContentImage(adminId: string, file: Express.Multer.File) {
    const contentType = validateEvidenceImage(file);
    const extension =
      contentType === "image/png"
        ? "png"
        : contentType === "image/webp"
          ? "webp"
          : "jpg";
    const digest = sha256(file.buffer);
    const objectKey = `admin-content/${adminId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${extension}`;
    const storage = await this.storage();
    try {
      await storage.s3.send(
        new PutObjectCommand({
          Bucket: storage.bucket,
          Key: objectKey,
          Body: file.buffer,
          ContentType: contentType,
          Metadata: { sha256: digest, purpose: "admin-content" },
        }),
      );
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch {
      throw new ServiceUnavailableException("图片暂时无法上传，请稍后再试");
    }
    const stored = await this.prisma.fileObject.create({
      data: {
        ownerUserId: null,
        objectKey,
        originalName: String(file.originalname || "content-image").slice(
          0,
          255,
        ),
        contentType,
        byteSize: file.buffer.length,
        sha256: digest,
        purpose: "admin-content",
      },
    });
    const publicBase = env("PUBLIC_BASE_URL", "http://localhost:8080").replace(
      /\/$/,
      "",
    );
    return {
      id: stored.id,
      url: `${publicBase}/api/saydian-app/v2/files/${stored.id}`,
      sha256: digest,
      byteSize: stored.byteSize,
    };
  }

  async uploadAdminAppPackage(adminId: string, file: Express.Multer.File, platformInput: string, productInput = "say-ring", stableName?: string) {
    const target = packageTarget(file?.originalname, platformInput, productInput);
    if (file.size <= 0 || file.size > 128 * 1024 * 1024 || file.buffer.length !== file.size) throw new BadRequestException("安装包大小必须在 128MB 以内");
    if (file.buffer[0] !== 0x50 || file.buffer[1] !== 0x4b) throw new BadRequestException("安装包格式不正确");
    return this.storeAppPackage(adminId, target, file.buffer, file.size, sha256(file.buffer), stableName);
  }

  private async uploadStagedAppPackage(adminId: string, file: StagedPackage, platform: string, product: string, name: string) {
    const target = packageTarget(name, platform, product), stream = createReadStream(file.path);
    stream.on("error", () => {}); // Storage/finished promises own errors, including early stream open failures.
    try { return await this.storeAppPackage(adminId, target, stream, file.size, file.sha256, name); }
    finally { stream.destroy(); await finished(stream, { cleanup: true }).catch(() => {}); }
  }

  private async storeAppPackage(adminId: string, target: ReturnType<typeof packageTarget>, body: Buffer | Readable, size: number, digest: string, stableName?: string) {
    const { product, platform, extension } = target;
    const fileName = stableName ?? `${product}-${platform}-${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
    if (stableName && (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(apk|hap)$/.test(stableName) || stableName.includes("..") || !stableName.startsWith(`${product}-${platform}-`) || !stableName.endsWith(`.${extension}`))) throw new BadRequestException("安装包存储标识不正确");
    const purpose = `app-package:${product}`;
    const contentType = extension === "apk" ? "application/vnd.android.package-archive" : "application/octet-stream";
    const objectKey = `app-packages/${product}/${platform}/${fileName}`;
    const storage = await this.storage();
    try {
      const command = new PutObjectCommand({
        Bucket: storage.bucket, Key: objectKey, Body: body, ContentLength: size,
        ...(Buffer.isBuffer(body) ? {} : { ChecksumAlgorithm: "SHA256" as const, ChecksumSHA256: Buffer.from(digest, "hex").toString("base64") }),
        ContentType: contentType, Metadata: { sha256: digest, purpose, adminId },
      });
      if (Buffer.isBuffer(body)) await storage.s3.send(command);
      else await storage.s3.send(command, { abortSignal: AbortSignal.timeout(120_000) });
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch { throw new ServiceUnavailableException("安装包暂时无法上传，请稍后重试"); }
    const record = { ownerUserId: null, objectKey, originalName: fileName, contentType, byteSize: size, sha256: digest, purpose };
    if (stableName) await this.prisma.fileObject.upsert({ where: { objectKey }, create: record, update: {} });
    else await this.prisma.fileObject.create({ data: record });
    return { fileName, url: `${product === "saidian" ? "" : "/global"}/api/saydian-app/v2/support/app-package/${fileName}`, sizeBytes: size, sha256: digest };
  }

  async publicAppPackage(fileNameInput: string) {
    const fileName = String(fileNameInput ?? "").trim();
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._-]*\.(apk|hap)$/.test(fileName) ||
      fileName.includes("..")
    ) {
      throw new NotFoundException("安装包不存在");
    }
    const file = await this.prisma.fileObject.findFirst({
      where: {
        originalName: fileName,
        purpose: `app-package:${fileName.startsWith("saydian-app-cn-") ? "saydian-app-cn" : fileName.startsWith("saidian-") ? "saidian" : fileName.startsWith("saydian-global-") ? "saydian-global" : "say-ring"}`,
        status: "ACTIVE",
      },
      orderBy: { createdAt: "desc" },
    });
    if (!file) throw new NotFoundException("安装包不存在");
    const storage = await this.storage();
    let result;
    try {
      result = await storage.s3.send(
        new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }),
      );
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch {
      throw new ServiceUnavailableException("安装包暂时无法读取，请稍后重试");
    }
    if (!result.Body) throw new NotFoundException("安装包不存在");
    return {
      body: result.Body as NodeJS.ReadableStream,
      contentType: file.contentType,
      byteSize: file.byteSize,
      sha256: file.sha256,
    };
  }

  async commerceEvidenceCapability() {
    try {
      await this.storage();
      return { enabled: true, ...evidenceLimits };
    } catch {
      return {
        enabled: false,
        ...evidenceLimits,
        reason: "图片服务未配置，暂不可上传；您仍可提交文字说明。",
      };
    }
  }

  async uploadCommerceEvidence(userId: string, file: Express.Multer.File) {
    const contentType = validateEvidenceImage(file),
      storage = await this.storage();
    const extension =
      contentType === "image/png"
        ? "png"
        : contentType === "image/webp"
          ? "webp"
          : "jpg";
    const objectKey = `${evidencePurpose}/${userId}/${randomUUID()}.${extension}`,
      digest = sha256(file.buffer);
    try {
      await storage.s3.send(
        new PutObjectCommand({
          Bucket: storage.bucket,
          Key: objectKey,
          Body: file.buffer,
          ContentType: contentType,
          Metadata: { sha256: digest, purpose: evidencePurpose },
        }),
      );
    } catch {
      throw new ServiceUnavailableException("图片暂时无法上传，请稍后重试");
    }
    const stored = await this.prisma.fileObject.create({
      data: {
        ownerUserId: userId,
        purpose: evidencePurpose,
        objectKey,
        originalName: String(file.originalname || "image").slice(0, 255),
        contentType,
        byteSize: file.buffer.length,
        sha256: digest,
      },
    });
    await markIntegrationVerified(this.prisma, "object_storage");
    return {
      id: stored.id,
      byteSize: stored.byteSize,
      contentType: stored.contentType,
      sha256: stored.sha256,
    };
  }

  async commerceEvidence(userId: string, id: string) {
    if (!evidenceId(id)) throw new NotFoundException("图片不存在");
    const file = await this.prisma.fileObject.findFirst({
      where: {
        id,
        ownerUserId: userId,
        purpose: evidencePurpose,
        status: "ACTIVE",
      },
    });
    if (!file || !evidenceLimits.contentTypes.includes(file.contentType))
      throw new NotFoundException("图片不存在");
    const storage = await this.storage();
    let result;
    try {
      result = await storage.s3.send(
        new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }),
      );
    } catch {
      throw new ServiceUnavailableException("图片暂时无法读取，请稍后重试");
    }
    if (!result.Body) throw new NotFoundException("图片不存在");
    return {
      body: result.Body as NodeJS.ReadableStream,
      contentType: file.contentType,
      byteSize: file.byteSize,
      sha256: file.sha256,
    };
  }

  async adminCommerceEvidence(
    admin: { id: string; role: string; roles?: string[] },
    saleId: string,
    fileId: string,
    requestId?: string,
  ) {
    if (
      !canAdminResource(
        admin.roles?.length ? admin.roles : [admin.role],
        "commerce-after-sales",
        "read",
      )
    )
      throw new ForbiddenException("无权查看售后图片");
    if (!evidenceId(saleId) || !evidenceId(fileId))
      throw new NotFoundException("售后图片不存在");
    const sale = await this.prisma.commerceAfterSale.findFirst({
      where: { id: saleId, evidenceImages: { has: `file:${fileId}` } },
      select: { order: { select: { userId: true } } },
    });
    if (!sale?.order.userId) throw new NotFoundException("售后图片不存在");
    const file = await this.commerceEvidence(sale.order.userId, fileId);
    await this.prisma.auditLog.create({
      data: {
        actorType: "ADMIN",
        actorId: admin.id,
        action: "COMMERCE_EVIDENCE_READ",
        entityType: "COMMERCE_AFTER_SALE",
        entityId: saleId,
        requestId: requestId ?? null,
        afterJson: { fileId },
      },
    });
    return file;
  }

  async storeLegacyEcgSamples(
    userId: string,
    rawSamples: unknown,
  ): Promise<{
    uploadObjectKey: string;
    sha256: string;
    sampleCount: number;
  }> {
    if (!Array.isArray(rawSamples) || rawSamples.length === 0) {
      throw new BadRequestException("心电波形数据不完整");
    }
    if (rawSamples.length > 1_000_000) {
      throw new BadRequestException("心电波形数据过大，请分段同步");
    }
    const samples = rawSamples.map((value) => Number(value));
    if (samples.some((value) => !Number.isFinite(value))) {
      throw new BadRequestException("心电波形数据格式不正确");
    }
    const compressed = gzipSync(Buffer.from(JSON.stringify(samples)), {
      level: 9,
    });
    if (compressed.byteLength > 25 * 1024 * 1024) {
      throw new BadRequestException("心电波形数据过大，请分段同步");
    }
    const digest = sha256(compressed);
    const objectKey = `ecg/${userId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.json.gz`;
    const storage = await this.storage();
    try {
      await storage.s3.send(
        new PutObjectCommand({
          Bucket: storage.bucket,
          Key: objectKey,
          Body: compressed,
          ContentType: "application/gzip",
          Metadata: { sha256: digest, purpose: "ecg" },
        }),
      );
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch {
      throw new ServiceUnavailableException("心电数据暂时无法上传，请稍后再试");
    }
    await this.prisma.fileObject.create({
      data: {
        ownerUserId: userId,
        objectKey,
        originalName: "legacy-ecg-samples.json.gz",
        contentType: "application/gzip",
        byteSize: compressed.byteLength,
        sha256: digest,
        purpose: "ecg",
      },
    });
    return {
      uploadObjectKey: objectKey,
      sha256: digest,
      sampleCount: samples.length,
    };
  }

  async uploadEcgArtifact(
    userId: string,
    file: Express.Multer.File,
    expectedSha256Input: string,
  ) {
    const contentTypes = new Set([
      "application/gzip",
      "application/x-gzip",
      "application/octet-stream",
    ]);
    if (!file || !contentTypes.has(file.mimetype)) {
      throw new BadRequestException("请上传 gzip 压缩的心电数据文件");
    }
    if (file.size <= 0 || file.size > 25 * 1024 * 1024) {
      throw new BadRequestException("心电数据文件大小不能超过25MB");
    }
    if (file.buffer[0] !== 0x1f || file.buffer[1] !== 0x8b) {
      throw new BadRequestException("心电数据文件不是有效的 gzip 格式");
    }
    const digest = sha256(file.buffer);
    const expectedSha256 = expectedSha256Input.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expectedSha256) || digest !== expectedSha256) {
      throw new BadRequestException("心电数据文件校验失败，请重新上传");
    }
    const objectKey = `ecg/${userId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.bin.gz`;
    const storage = await this.storage();
    try {
      await storage.s3.send(
        new PutObjectCommand({
          Bucket: storage.bucket,
          Key: objectKey,
          Body: file.buffer,
          ContentType: "application/gzip",
          Metadata: { sha256: digest, purpose: "ecg" },
        }),
      );
      await markIntegrationVerified(this.prisma, "object_storage");
    } catch {
      throw new ServiceUnavailableException("心电数据暂时无法上传，请稍后再试");
    }
    const stored = await this.prisma.fileObject.create({
      data: {
        ownerUserId: userId,
        objectKey,
        originalName: file.originalname.slice(0, 255),
        contentType: "application/gzip",
        byteSize: file.size,
        sha256: digest,
        purpose: "ecg",
      },
    });
    return {
      id: stored.id,
      uploadObjectKey: stored.objectKey,
      sha256: stored.sha256,
      byteSize: stored.byteSize,
    };
  }

  async privateEcgArtifact(ownerUserId: string, clientRecordId: string) {
    const record = await this.prisma.healthRecord.findUnique({
      where: { userId_clientRecordId: { userId: ownerUserId, clientRecordId } },
      include: { ecgArtifact: true },
    });
    const artifact = record?.ecgArtifact;
    if (!record || record.metric !== "ECG" || !artifact) {
      throw new NotFoundException("暂无心电波形");
    }
    const file = await this.prisma.fileObject.findUnique({ where: { objectKey: artifact.objectKey } });
    if (!file || file.status !== "ACTIVE" || file.purpose !== "ecg" ||
        file.ownerUserId !== ownerUserId || file.sha256 !== artifact.sha256) {
      throw new NotFoundException("暂无心电波形");
    }
    const storage = await this.storage();
    let object;
    try {
      object = await storage.s3.send(new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }));
    } catch {
      throw new ServiceUnavailableException("波形加载失败，请重试");
    }
    if (!object.Body) throw new NotFoundException("暂无心电波形");
    return { body: object.Body as NodeJS.ReadableStream,
      byteSize: file.byteSize, sha256: artifact.sha256,
      sampleRateHz: artifact.sampleRateHz, sampleCount: artifact.sampleCount };
  }

  async publicImage(id: string, widthInput: unknown) {
    const width = publicImageWidth(widthInput);
    if (!isUuid(id)) throw new NotFoundException("商品图片不存在");
    // Recheck the source even on cache hits: cached bytes never widen public scope.
    const file = await this.prisma.fileObject.findFirst({ where: { id, status: "ACTIVE", purpose: "admin-content", ownerUserId: null } });
    if (!file || !allowedImageTypes.has(file.contentType)) throw new NotFoundException("商品图片不存在");
    if (file.byteSize <= 0 || file.byteSize > 10 * 1024 * 1024) throw new BadRequestException("商品图片过大");
    const value = await this.publicImageVariants.get(file.sha256, width, async () => {
      const storage = await this.storage();
      let result;
      try { result = await storage.s3.send(new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }), { abortSignal: AbortSignal.timeout(10_000) }); }
      catch { throw new ServiceUnavailableException("商品图片暂时无法读取"); }
      if (!result.Body) throw new NotFoundException("商品图片不存在");
      const stream = result.Body as Readable;
      const timer = setTimeout(() => stream.destroy(new Error("Image read timeout")), 10_000);
      timer.unref();
      const chunks: Buffer[] = []; let size = 0;
      try {
        for await (const chunk of stream) {
          const bytes = Buffer.from(chunk); size += bytes.length;
          if (size > file.byteSize || size > 10 * 1024 * 1024) throw new Error("Image size mismatch");
          chunks.push(bytes);
        }
        if (size !== file.byteSize) throw new Error("Image size mismatch");
        return Buffer.concat(chunks, size);
      } catch { throw new ServiceUnavailableException("商品图片暂时无法读取"); }
      finally { clearTimeout(timer); stream.destroy(); }
    });
    return { body: Readable.from([value.bytes]), contentType: value.contentType, byteSize: value.bytes.length, sha256: value.sha256 };
  }

  async publicFile(id: string) {
    const file = await this.prisma.fileObject.findUnique({ where: { id } });
    if (
      !file ||
      file.status !== "ACTIVE" ||
      !["avatar", "admin-content"].includes(file.purpose)
    ) {
      throw new NotFoundException("文件不存在");
    }
    if (isSayRingLocalAvatarKey(file.objectKey)) {
      if (file.purpose !== "avatar") throw new NotFoundException("文件不存在");
      const bytes = await readSayRingAvatar(
        file.objectKey,
        file.byteSize,
        file.sha256,
      );
      return {
        body: Readable.from([bytes]),
        contentType: file.contentType,
        byteSize: bytes.length,
        sha256: file.sha256,
      };
    }
    const storage = await this.storage();
    const result = await storage.s3.send(
      new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }),
    );
    await markIntegrationVerified(this.prisma, "object_storage");
    if (!result.Body) throw new NotFoundException("文件不存在");
    return {
      body: result.Body as NodeJS.ReadableStream,
      contentType: file.contentType,
      byteSize: file.byteSize,
      sha256: file.sha256,
    };
  }

  private async customerPartner(id: string) {
    if (!isUuid(id) || !(await this.prisma.brandPartner.findUnique({ where: { id }, select: { id: true } })))
      throw new NotFoundException("品牌伙伴不存在");
  }

  async partnerCustomerImages(partnerId: string, pageInput: unknown) {
    await this.customerPartner(partnerId);
    const page = Math.max(1, Math.min(100000, Math.floor(Number(pageInput) || 1)));
    const where = { purpose: `partner-customer:${partnerId}`, status: "ACTIVE" };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.fileObject.findMany({ where, select: { id: true, originalName: true, byteSize: true, contentType: true, createdAt: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
      this.prisma.fileObject.count({ where }),
    ]);
    return { items, total, page, pageSize: 10 };
  }

  async uploadPartnerCustomerImage(adminId: string, partnerId: string, file: Express.Multer.File, requestId: string) {
    await this.customerPartner(partnerId);
    const contentType = await validatePartnerCustomerImage(file);
    const purpose = `partner-customer:${partnerId}`;
    if (await this.prisma.fileObject.count({ where: { purpose, status: "ACTIVE" } }) >= 200)
      throw new BadRequestException("每个伙伴最多保存200张客户资料图片");
    const objectKey = `partner-customer/${partnerId}/${randomUUID()}`;
    const digest = sha256(file.buffer);
    const storage = await this.storage();
    try {
      await storage.s3.send(new PutObjectCommand({ Bucket: storage.bucket, Key: objectKey, Body: file.buffer, ContentType: contentType, Metadata: { sha256: digest, purpose: "partner-customer" } }), { abortSignal: AbortSignal.timeout(30_000) });
    } catch { throw new ServiceUnavailableException("客户资料图片暂时无法上传，请稍后再试"); }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "BrandPartner" WHERE id = ${partnerId}::uuid FOR UPDATE`;
      if (await tx.fileObject.count({ where: { purpose, status: "ACTIVE" } }) >= 200)
        throw new BadRequestException("每个伙伴最多保存200张客户资料图片");
      const stored = await tx.fileObject.create({ data: { objectKey, originalName: String(file.originalname || "customer-image").slice(0, 255), contentType, byteSize: file.buffer.length, sha256: digest, purpose }, select: { id: true, originalName: true, byteSize: true, contentType: true, createdAt: true } });
      await tx.auditLog.create({ data: { actorType: "ADMIN", actorId: adminId, action: "PARTNER_CUSTOMER_IMAGE_UPLOADED", entityType: "BRAND_PARTNER", entityId: partnerId, afterJson: { fileId: stored.id }, requestId } });
      return stored;
    });
  }

  async partnerCustomerImage(adminId: string, partnerId: string, id: string, requestId: string) {
    await this.customerPartner(partnerId);
    if (!isUuid(id)) throw new NotFoundException("客户资料图片不存在");
    const file = await this.prisma.fileObject.findFirst({ where: { id, purpose: `partner-customer:${partnerId}`, status: "ACTIVE" } });
    if (!file || !allowedImageTypes.has(file.contentType)) throw new NotFoundException("客户资料图片不存在");
    await this.prisma.auditLog.create({ data: { actorType: "ADMIN", actorId: adminId, action: "PARTNER_CUSTOMER_IMAGE_READ", entityType: "BRAND_PARTNER", entityId: partnerId, afterJson: { fileId: id }, requestId } });
    const storage = await this.storage();
    const result = await storage.s3.send(new GetObjectCommand({ Bucket: storage.bucket, Key: file.objectKey }), { abortSignal: AbortSignal.timeout(10_000) });
    if (!result.Body) throw new NotFoundException("客户资料图片不存在");
    return { body: result.Body as NodeJS.ReadableStream, contentType: file.contentType, byteSize: file.byteSize };
  }

  private async storage() {
    const integration = await this.prisma.integrationConfig.findUnique({
      where: { key: "object_storage" },
    });
    if (!integration || integration.state !== IntegrationState.CONFIGURED) {
      throw new ServiceUnavailableException("文件服务暂时无法使用，请稍后再试");
    }
    const publicConfig = safeObject(integration.publicConfig);
    const secrets = await this.integrationSecrets.resolve("object_storage", {
      endpoint: "OBJECT_STORAGE_ENDPOINT",
      bucket: "OBJECT_STORAGE_BUCKET",
      region: "OBJECT_STORAGE_REGION",
      accessKeyId: "OBJECT_STORAGE_ACCESS_KEY",
      secretAccessKey: "OBJECT_STORAGE_SECRET_KEY",
      forcePathStyle: "OBJECT_STORAGE_FORCE_PATH_STYLE",
    });
    const endpoint = String(
      publicConfig.endpoint ?? secrets.endpoint ?? "",
    ).trim();
    const bucket = String(publicConfig.bucket ?? secrets.bucket ?? "").trim();
    const region = String(
      publicConfig.region ?? secrets.region ?? "us-east-1",
    ).trim();
    const accessKeyId = secrets.accessKeyId ?? "";
    const secretAccessKey = secrets.secretAccessKey ?? "";
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      throw new ServiceUnavailableException("文件服务暂时无法使用，请稍后再试");
    }
    const configuredForcePathStyle =
      publicConfig.forcePathStyle ?? secrets.forcePathStyle;
    const forcePathStyle =
      configuredForcePathStyle === true ||
      ["1", "true", "yes"].includes(
        String(configuredForcePathStyle ?? "").toLowerCase(),
      );
    return {
      bucket,
      s3: new S3Client({
        endpoint,
        region,
        forcePathStyle,
        credentials: { accessKeyId, secretAccessKey },
      }),
    };
  }
}

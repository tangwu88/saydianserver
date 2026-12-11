import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { IntegrationState } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../common/prisma.service";
import { env } from "../common/environment";
import { isUuid, safeObject } from "../common/crypto";
import { IntegrationSecretsService } from "../common/integration-secrets.service";
import { markIntegrationVerified } from "../common/integration-health";

import { globalLocale } from "../auth/global-identity";
import { callChatProvider } from "./ai-chat-provider";
import { globalLegalBundle } from "../auth/global-legal";
import { renderSayRingLegalPage } from "./say-ring-legal-page";
import { contentProduct, contentProductFilter } from "./content-product";
import { assertSayRingModuleVisible } from "../common/say-ring-module-visibility";
import { businessWritesPaused } from "@saydian/app-contracts";
import { healthScreenQwenEndpoint } from "@saydian/health-domain";
import { ECG_AI_NOTICE, ECG_AI_DISCLOSURE, ECG_AI_LIMITATION, ECG_AI_PROMPT, ecgNoticeVersion, parseEcgInput, parseEcgReply } from "./ecg-interpretation";

@Injectable()
export class ContentService {
  private readonly ecgInFlight = new Set<string>();
  private readonly logger = new Logger(ContentService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly integrationSecrets: IntegrationSecretsService,
  ) {}

  async categories(parentId?: string, locale?: string, productInput?: string, platform?: string) {
    contentProduct(productInput);
    await assertSayRingModuleVisible(this.prisma, "health_library", productInput, platform);
    return this.prisma.articleCategory.findMany({
      where: {
        enabled: true,
        parentId: parentId || null,
        ...{ locale: globalLocale(locale) },
      },
      orderBy: [{ sort: "desc" }, { name: "asc" }],
    });
  }

  async articles(
    categoryId?: string,
    pageInput = 1,
    pageSizeInput = 20,
    locale?: string,
    productInput?: string,
    platform?: string,
    search?: string,
  ) {
    const product = contentProduct(productInput);
    if (
      !Number.isSafeInteger(Number(pageInput)) ||
      Number(pageInput) < 1 ||
      !Number.isSafeInteger(Number(pageSizeInput)) ||
      Number(pageSizeInput) < 1
    ) {
      throw new BadRequestException("分页参数必须为正整数");
    }
    const page = Number(pageInput);
    const pageSize = Math.min(Number(pageSizeInput), 50);
    if (!Number.isSafeInteger((page - 1) * pageSize)) {
      throw new BadRequestException("分页参数超出范围");
    }
    await assertSayRingModuleVisible(this.prisma, "health_library", productInput, platform);
    const query = typeof search === "string" ? search.trim().slice(0,80) : "";
    const where = {
      status: "PUBLISHED",
      publishedAt: { lte: new Date() },
      ...(categoryId ? { categoryId } : {}),
      ...{ locale: globalLocale(locale) },
      product: contentProductFilter(product),
      ...(query ? {OR: [{title:{contains:query,mode:"insensitive" as const}},{summary:{contains:query,mode:"insensitive" as const}}]} : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.article.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          legacyId: true,
          categoryId: true,
          title: true,
          locale: true,
          summary: true,
          coverUrl: true,
          publishedAt: true,
        },
      }),
      this.prisma.article.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async article(id: string, locale?: string, productInput?: string, platform?: string) {
    const product = contentProduct(productInput);
    await assertSayRingModuleVisible(this.prisma, "health_library", productInput, platform);
    const article = await this.prisma.article.findFirst({
      where: {
        OR: [...(isUuid(id) ? [{ id }] : []), { legacyId: id }],
        status: "PUBLISHED",
        ...{ locale: globalLocale(locale) },
        publishedAt: { lte: new Date() },
        product: contentProductFilter(product),
      },
    });
    if (!article) throw new NotFoundException("文章不存在");
    return article;
  }

  async legalDocument(documentType: string, version?: string, locale?: string) {
    {
      const document = await this.prisma.globalLegalDocument.findFirst({
        where: {
          documentType,
          locale: globalLocale(locale),
          reviewed: true,
          ...(version ? { version } : { active: true }),
          publishedAt: { lte: new Date() },
        },
        orderBy: { publishedAt: "desc" },
      });
      if (!document)
        throw new NotFoundException("The requested document is not available.");
      return document;
    }
  }

  async sayRingLegalPage(type: string) {
    if (type !== "privacy" && type !== "terms")
      throw new NotFoundException("The requested document is not available.");
    const bundle = await globalLegalBundle(this.prisma, "zh-Hans", "say-ring");
    if (!bundle)
      throw new ServiceUnavailableException("No current reviewed Say Ring document is available.");
    const published = { locale: bundle.locale, active: true, reviewed: true, publishedAt: { lte: new Date() } };
    const document = await this.prisma.globalLegalDocument.findFirst({
      where: { ...published, documentType: bundle.documentTypes[type === "privacy" ? "privacyPolicy" : "userAgreement"], version: bundle.consentVersion },
    });
    // A publication change between reads must not expose a retired version.
    if (!document?.contentHtml.trim())
      throw new ServiceUnavailableException("The published Say Ring document changed. Please try again.");
    const sleepNotice = type === "privacy" ? await this.prisma.globalLegalDocument.findFirst({
      where: { ...published, documentType: "say_ring_sleep_analysis" },
      orderBy: { publishedAt: "desc" },
    }) : null;
    return renderSayRingLegalPage(document, sleepNotice?.contentHtml.trim() ? sleepNotice : null);
  }

  async aiHistory(userId: string, clientSessionId?: string) {
    const conversations = await this.prisma.aiConversation.findMany({
      where: { userId, ...(clientSessionId ? { clientSessionId } : {}) },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
      take: clientSessionId ? 1 : 20,
    });
    return conversations;
  }

  async sendAiMessage(userId: string, input: unknown) {
    const body = safeObject(input);
    const content = String(body.content ?? body.message ?? "").trim();
    if (!content || content.length > 4000)
      throw new BadRequestException("请输入健康问题");
    const aiSettings = await this.aiSettings();
    const clientSessionId = String(
      body.sessionId ?? body.session_id ?? "",
    ).trim();
    const conversation = clientSessionId
      ? await this.prisma.aiConversation.findFirst({
          where: { userId, clientSessionId },
        })
      : null;
    const locale = globalLocale(
      body.locale ??
        conversation?.locale ??
        (
          await this.prisma.user.findUnique({
            where: { id: userId },
            select: { locale: true },
          })
        )?.locale,
    );
    const active =
      conversation ??
      (await this.prisma.aiConversation.create({
        data: {
          userId,
          clientSessionId: clientSessionId || null,
          title: content.slice(0, 40),
          ...(locale ? { locale } : {}),
        },
      }));
    if (conversation && locale && conversation.locale !== locale)
      await this.prisma.aiConversation.update({
        where: { id: conversation.id },
        data: { locale },
      });
    await this.prisma.aiMessage.create({
      data: { conversationId: active.id, role: "user", content },
    });
    const reply = await this.callAiProvider(content, aiSettings, locale);
    await markIntegrationVerified(this.prisma, "ai");
    const saved = await this.prisma.aiMessage.create({
      data: {
        conversationId: active.id,
        role: "assistant",
        content: reply,
        provider: aiSettings.provider,
      },
    });
    return {
      id: saved.id,
      conversationId: active.id,
      role: saved.role,
      content: saved.content,
      createdAt: saved.createdAt.toISOString(),
    };
  }

  private async callAiProvider(
    content: string,
    settings: {
      provider: string;
      baseUrl: string;
      apiKey: string;
      model: string;
    },
    locale?: string,
  ): Promise<string> {
    return callChatProvider(content, settings, locale, (failure) =>
      this.logger.warn(failure),
    );
  }

  private async ecgSettings() {
    const settings = await this.aiSettings();
    if (!healthScreenQwenEndpoint(settings.baseUrl) || !/^qwen[\w.-]{0,80}$/.test(settings.model)) {
      throw new ServiceUnavailableException("心电 AI 解读尚未配置支持的千问模型");
    }
    return settings;
  }

  async ecgInterpretationNotice() {
    const settings = await this.ecgSettings();
    return {
      noticeVersion: ecgNoticeVersion(settings.model, settings.baseUrl),
      provider: "阿里云千问", model: settings.model,
      disclosure: ECG_AI_DISCLOSURE, limitation: ECG_AI_LIMITATION,
      rememberConsentSupported: true,
    };
  }

  async interpretEcg(userId: string, body: unknown, gate: () => Promise<unknown>) {
    const input = parseEcgInput(body);
    if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停新增 AI 授权");
    if (this.ecgInFlight.has(userId)) throw new ConflictException("本次心电解读正在进行，请稍候");
    this.ecgInFlight.add(userId);
    try {
      const settings = await this.ecgSettings();
      const noticeVersion = ecgNoticeVersion(settings.model, settings.baseUrl);
      if (input.noticeVersion !== noticeVersion) throw new ConflictException("心电 AI 说明已更新，请重新阅读并授权");
      await gate();
      const now = new Date();
      await this.prisma.consentRecord.create({
        data: { userId, documentType: ECG_AI_NOTICE, version: `${noticeVersion}:${randomUUID()}`, source: "saydian-app-cn:ecg:confirmed-use", acceptedAt: now },
      });
      // No patient identifiers, raw record, request body or provider reply is persisted/logged.
      await gate();
      if (businessWritesPaused(process.env)) throw new ConflictException("当前暂停新增 AI 分析");
      const current = await this.ecgSettings();
      if (ecgNoticeVersion(current.model, current.baseUrl) !== noticeVersion) throw new ConflictException("模型配置已变化，请重新授权");
      const raw = await callChatProvider(JSON.stringify(input.payload), current, "zh-Hans", failure => this.logger.warn(failure), { systemPrompt: ECG_AI_PROMPT, maxTokens: 900, temperature: 0.1, timeoutMs: 50_000 });
      const result = parseEcgReply(raw);
      await gate();
      const latest = await this.ecgSettings();
      if (ecgNoticeVersion(latest.model, latest.baseUrl) !== noticeVersion) throw new ConflictException("模型配置已变化，请重新授权");
      return { ...result, provider: "阿里云千问", model: current.model, generatedAt: new Date().toISOString(), noticeVersion, limitation: ECG_AI_LIMITATION };
    } finally { this.ecgInFlight.delete(userId); }
  }

  private async aiSettings() {
    const integration = await this.prisma.integrationConfig.findUnique({
      where: { key: "ai" },
    });
    const publicConfig = safeObject(integration?.publicConfig);
    const provider = String(
      publicConfig.provider ?? env("AI_PROVIDER", "disabled"),
    ).trim();
    if (
      integration?.state !== IntegrationState.CONFIGURED ||
      provider === "disabled"
    ) {
      throw new ServiceUnavailableException({
        errorKey: "AI_NOT_CONFIGURED",
        message: "AI service is not configured.",
      });
    }
    const secrets = await this.integrationSecrets.resolve("ai", {
      apiKey: "AI_API_KEY",
      baseUrl: "AI_BASE_URL",
      model: "AI_MODEL",
    });
    const baseUrl = String(
      publicConfig.baseUrl ?? secrets.baseUrl ?? "",
    ).replace(/\/$/, "");
    const apiKey = secrets.apiKey ?? "";
    const model = String(
      publicConfig.model ?? secrets.model ?? "configured-model",
    );
    if (!baseUrl || !apiKey) {
      throw new ServiceUnavailableException({
        errorKey: "AI_NOT_CONFIGURED",
        message: "AI service is not configured.",
      });
    }
    return { provider, baseUrl, apiKey, model };
  }
}

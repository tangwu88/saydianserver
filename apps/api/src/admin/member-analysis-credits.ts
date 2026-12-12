import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { CreditLedgerType, Prisma, UserStatus } from "@prisma/client";
import {
  activeAnalysisMemberships,
  analysisCreditTotal,
  lockReportCredits,
} from "@saydian/health-domain";
import { isUuid, safeObject } from "../common/crypto";
import type { PrismaService } from "../common/prisma.service";

const sourceType = "admin_analysis_credit_adjustment";
const auditAction = "MEMBER_ANALYSIS_CREDITS_ADJUSTED";
const postgresIntMax = 2_147_483_647;

export async function adjustMemberAnalysisCredits(
  prisma: PrismaService,
  actorId: string,
  memberIdInput: string,
  requestId: string,
  input: Record<string, unknown>,
) {
  if (!isUuid(memberIdInput)) throw new BadRequestException("会员编号无效");
  const memberId = memberIdInput.toLowerCase();
  const { delta } = input;
  if (
    typeof delta !== "number" ||
    !Number.isSafeInteger(delta) ||
    delta === 0 ||
    Math.abs(delta) > postgresIntMax
  ) {
    throw new BadRequestException("调整次数须为有效的非零整数");
  }
  const reason =
    typeof input.reason === "string"
      ? input.reason.replace(/\s+/g, " ").trim()
      : "";
  if (reason.length < 2 || reason.length > 200) {
    throw new BadRequestException("请填写 2 至 200 字的调整原因");
  }
  const requestKey =
    typeof input.idempotencyKey === "string"
      ? input.idempotencyKey.toLowerCase()
      : "";
  if (!isUuid(requestKey)) throw new BadRequestException("调整请求编号无效");
  const ledgerKey = `admin-analysis-credit:${requestKey}`;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockReportCredits(tx, memberId);
      const [member] = await tx.$queryRaw<
        Array<{ status: UserStatus }>
      >`SELECT status::text FROM "User" WHERE id = ${memberId}::uuid FOR NO KEY UPDATE`;
      if (!member) throw new NotFoundException("会员不存在");
      if (
        member.status === UserStatus.DELETION_PENDING ||
        member.status === UserStatus.DELETED
      ) {
        throw new ConflictException("注销流程中的会员不能调整分析次数");
      }

      const existing = await tx.reportCreditLedger.findUnique({
        where: { idempotencyKey: ledgerKey },
        select: { userId: true, sourceType: true, sourceId: true },
      });
      const now = new Date();
      const total = await analysisCreditTotal(tx, memberId, now);
      const before = Math.max(0, total);
      if (existing) {
        if (
          existing.userId !== memberId ||
          existing.sourceType !== sourceType
        ) {
          throw new ConflictException("调整请求编号已被使用");
        }
        const audit = await tx.auditLog.findUnique({
          where: { id: existing.sourceId },
          select: { actorId: true, action: true, afterJson: true },
        });
        const previous = safeObject(audit?.afterJson);
        if (
          audit?.actorId !== actorId ||
          audit?.action !== auditAction ||
          previous.delta !== delta ||
          previous.reason !== reason
        ) {
          throw new ConflictException("调整请求编号已被使用");
        }
        return { remainingCredits: before, repeated: true };
      }

      if (delta < 0 && -delta > before) {
        throw new ConflictException("剩余分析次数不足，无法扣减");
      }
      const after = Math.max(0, total + delta);
      if (after > postgresIntMax)
        throw new BadRequestException("分析次数超过系统上限");

      const adjustments: Array<{
        delta: number;
        membershipId: string | null;
        expiresAt: Date | null;
      }> = [];
      if (delta > 0) {
        adjustments.push({ delta, membershipId: null, expiresAt: null });
      } else {
        // Use the same earliest-expiry order as analysis. A deduction from an
        // expiring balance must not become a debt against future grants.
        const active = activeAnalysisMemberships(memberId, now);
        const memberships = await tx.healthMembership.findMany({
          where: { ...active, remainingCredits: { gt: 0 } },
          select: { id: true, remainingCredits: true, expiresAt: true },
          orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        });
        let remaining = -delta;
        for (const membership of memberships) {
          if (remaining === 0) break;
          const deducted = Math.min(remaining, membership.remainingCredits);
          const changed = await tx.healthMembership.updateMany({
            where: {
              ...active,
              id: membership.id,
              remainingCredits: { gte: deducted },
            },
            data: { remainingCredits: { decrement: deducted } },
          });
          if (changed.count !== 1)
            throw new ConflictException("分析次数已变化，请刷新后重试");
          adjustments.push({
            delta: -deducted,
            membershipId: membership.id,
            expiresAt: membership.expiresAt,
          });
          remaining -= deducted;
        }
        if (remaining > 0)
          adjustments.push({
            delta: -remaining,
            membershipId: null,
            expiresAt: null,
          });
      }

      const audit = await tx.auditLog.create({
        data: {
          actorType: "ADMIN",
          actorId,
          action: auditAction,
          entityType: "REPORT_CREDIT_BALANCE",
          entityId: memberId,
          requestId,
          beforeJson: { remainingCredits: before },
          afterJson: { delta, remainingCredits: after, reason },
        },
        select: { id: true },
      });
      let runningTotal = total;
      for (const [index, adjustment] of adjustments.entries()) {
        runningTotal += adjustment.delta;
        await tx.reportCreditLedger.create({
          data: {
            ...adjustment,
            userId: memberId,
            type: CreditLedgerType.ADMIN_ADJUSTMENT,
            balanceAfter: Math.max(0, runningTotal),
            sourceType,
            sourceId: audit.id,
            idempotencyKey: index === 0 ? ledgerKey : `${ledgerKey}:${index}`,
            note: reason,
          },
        });
      }
      return { remainingCredits: after, repeated: false };
    });
  } catch (error) {
    // Requests for two different members lock different balances. The ledger's
    // unique key still prevents a reused request from committing twice.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ConflictException("调整请求编号已被使用");
    }
    throw error;
  }
}

import { differenceInDays } from 'date-fns';
import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError } from '../../../shared/errors/AppError';
import { AntiCheatFlag, ResumeMergeStatus } from '../../../shared/types/enums';
import type { HandleFlagInput, MergeResumeInput, ResolveMergeInput, FindDuplicatesInput } from './dto/anticheat.dto';

export interface DuplicateCandidate {
  referralId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string | null;
  similarityScore: number;
  matchedFields: string[];
}

export class AntiCheatService {
  async runAllChecks(referralId: string) {
    const flags: AntiCheatFlag[] = [];

    const selfReferral = await this.checkSelfReferral(referralId);
    if (selfReferral) flags.push(AntiCheatFlag.SELF_REFERRAL);

    const cooldownViolation = await this.checkCooldown(referralId);
    if (cooldownViolation) flags.push(AntiCheatFlag.COOLDOWN_VIOLATION);

    const duplicates = await this.findDuplicatesForReferral(referralId);
    if (duplicates.length > 0) flags.push(AntiCheatFlag.DUPLICATE_RESUME);

    if (flags.length > 0) {
      await prisma.referral.update({
        where: { id: referralId },
        data: {
          antiCheatFlags: flags,
          antiCheatChecked: true,
          isDuplicate: flags.includes(AntiCheatFlag.DUPLICATE_RESUME),
        },
      });

      for (const flag of flags) {
        await prisma.antiCheatRecord.create({
          data: {
            referralId,
            flag,
            severity: flag === AntiCheatFlag.SELF_REFERRAL ? 'HIGH' : 'MEDIUM',
            details:
              flag === AntiCheatFlag.DUPLICATE_RESUME
                ? { matches: duplicates.map((d) => d.referralId) }
                : undefined,
          },
        });
      }
    } else {
      await prisma.referral.update({
        where: { id: referralId },
        data: { antiCheatChecked: true, antiCheatFlags: [] },
      });
    }

    return { referralId, flags, duplicates };
  }

  async checkSelfReferral(referralId: string): Promise<boolean> {
    const referral = await prisma.referral.findUnique({
      where: { id: referralId },
      include: { referrer: true },
    });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }

    const emailMatch =
      referral.candidateEmail.toLowerCase() === referral.referrer.email.toLowerCase();
    const phoneMatch =
      referral.candidatePhone &&
      referral.referrer.phone &&
      this.normalizePhone(referral.candidatePhone) === this.normalizePhone(referral.referrer.phone);

    if (emailMatch || phoneMatch) {
      logger.warn({ referralId, referrerId: referral.referrerId }, '检测到自我推荐');
      return true;
    }

    return false;
  }

  async checkCooldown(referralId: string): Promise<boolean> {
    const referral = await prisma.referral.findUnique({
      where: { id: referralId },
      include: { position: true },
    });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }

    const cooldownDays = referral.position.cooldownDays || 180;
    const today = new Date();

    const historyMatch = await prisma.employeeHistory.findFirst({
      where: {
        OR: [
          { email: { equals: referral.candidateEmail, mode: 'insensitive' } },
          ...(referral.candidatePhone
            ? [{ employeeId: this.normalizePhone(referral.candidatePhone) }]
            : []),
        ],
      },
      orderBy: { resignationDate: 'desc' },
    });

    if (historyMatch && historyMatch.lastWorkDate) {
      const daysSinceResign = differenceInDays(today, historyMatch.lastWorkDate);
      if (daysSinceResign < cooldownDays) {
        logger.warn(
          { referralId, daysSinceResign, cooldownDays },
          '检测到离职回流冷却期违规',
        );
        return true;
      }
    }

    return false;
  }

  async findDuplicatesForReferral(referralId: string): Promise<DuplicateCandidate[]> {
    const referral = await prisma.referral.findUnique({ where: { id: referralId } });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }

    return this.findDuplicates({
      candidateName: referral.candidateName,
      candidateEmail: referral.candidateEmail,
      candidatePhone: referral.candidatePhone ?? undefined,
      candidateIdCard: referral.candidateIdCard ?? undefined,
      threshold: 0.7,
    });
  }

  async findDuplicates(input: FindDuplicatesInput): Promise<DuplicateCandidate[]> {
    const { candidateName, candidateEmail, candidatePhone, candidateIdCard, threshold } = input;
    if (!candidateName && !candidateEmail && !candidatePhone && !candidateIdCard) {
      throw new BadRequestError('至少提供一个匹配字段');
    }

    const orConditions: Record<string, unknown>[] = [];
    if (candidateEmail) {
      orConditions.push({ candidateEmail: { equals: candidateEmail, mode: 'insensitive' } });
    }
    if (candidatePhone) {
      orConditions.push({ candidatePhone: this.normalizePhone(candidatePhone) });
    }
    if (candidateIdCard) {
      orConditions.push({ candidateIdCard });
    }
    if (candidateName) {
      orConditions.push({ candidateName: { contains: candidateName, mode: 'insensitive' } });
    }

    const candidates = await prisma.referral.findMany({
      where: {
        OR: orConditions,
      },
      select: {
        id: true,
        candidateName: true,
        candidateEmail: true,
        candidatePhone: true,
      },
      take: 20,
    });

    const results: DuplicateCandidate[] = [];
    for (const c of candidates) {
      const { score, matchedFields } = this.calculateSimilarity(input, {
        candidateName: c.candidateName,
        candidateEmail: c.candidateEmail,
        candidatePhone: c.candidatePhone ?? undefined,
      });

      if (score >= threshold) {
        results.push({
          referralId: c.id,
          candidateName: c.candidateName,
          candidateEmail: c.candidateEmail,
          candidatePhone: c.candidatePhone,
          similarityScore: score,
          matchedFields,
        });
      }
    }

    return results.sort((a, b) => b.similarityScore - a.similarityScore);
  }

  private calculateSimilarity(
    a: { candidateName?: string; candidateEmail?: string; candidatePhone?: string; candidateIdCard?: string },
    b: { candidateName: string; candidateEmail: string; candidatePhone?: string },
  ): { score: number; matchedFields: string[] } {
    const matchedFields: string[] = [];
    let totalWeight = 0;
    let matchWeight = 0;

    if (a.candidateEmail && b.candidateEmail) {
      totalWeight += 0.4;
      if (a.candidateEmail.toLowerCase() === b.candidateEmail.toLowerCase()) {
        matchWeight += 0.4;
        matchedFields.push('email');
      }
    }

    if (a.candidatePhone && b.candidatePhone) {
      totalWeight += 0.3;
      if (this.normalizePhone(a.candidatePhone) === this.normalizePhone(b.candidatePhone)) {
        matchWeight += 0.3;
        matchedFields.push('phone');
      }
    }

    if (a.candidateName && b.candidateName) {
      totalWeight += 0.2;
      const nameSim = this.nameSimilarity(a.candidateName, b.candidateName);
      if (nameSim >= 0.9) {
        matchWeight += 0.2;
        matchedFields.push('name');
      }
    }

    if (a.candidateIdCard) {
      totalWeight += 0.1;
    }

    const score = totalWeight > 0 ? matchWeight / totalWeight : 0;
    return { score, matchedFields };
  }

  private normalizePhone(phone: string): string {
    return phone.replace(/[\s\-+()]/g, '');
  }

  private nameSimilarity(a: string, b: string): number {
    const normalizedA = a.trim().toLowerCase();
    const normalizedB = b.trim().toLowerCase();
    if (normalizedA === normalizedB) return 1;
    const setA = new Set(normalizedA);
    const setB = new Set(normalizedB);
    const intersection = new Set([...setA].filter((x) => setB.has(x)));
    const union = new Set([...setA, ...setB]);
    return intersection.size / union.size;
  }

  async mergeResumes(input: MergeResumeInput & { mergedBy: string }) {
    const { primaryId, duplicateIds, mergedBy } = input;

    const primary = await prisma.referral.findUnique({ where: { id: primaryId } });
    if (!primary) {
      throw new NotFoundError('主推荐记录不存在');
    }

    const duplicates = await prisma.referral.findMany({
      where: { id: { in: duplicateIds } },
    });
    if (duplicates.length !== duplicateIds.length) {
      throw new NotFoundError('部分重复记录不存在');
    }

    const matchedFields = ['email', 'name'];

    const result = await prisma.$transaction(async (tx) => {
      const mergeRecord = await tx.resumeMergeRecord.create({
        data: {
          primaryId,
          duplicateIds,
          status: ResumeMergeStatus.MERGED,
          matchedFields,
          similarityScore: 0.9,
          mergedBy,
          mergedAt: new Date(),
        },
      });

      await tx.referral.updateMany({
        where: { id: { in: duplicateIds } },
        data: {
          isDuplicate: true,
          duplicateOfId: primaryId,
        },
      });

      return mergeRecord;
    });

    logger.info({ primaryId, duplicateIds }, '简历合并成功');
    return result;
  }

  async resolveMerge(recordId: string, input: ResolveMergeInput & { handledBy: string }) {
    const record = await prisma.resumeMergeRecord.findUnique({ where: { id: recordId } });
    if (!record) {
      throw new NotFoundError('合并记录不存在');
    }

    return prisma.resumeMergeRecord.update({
      where: { id: recordId },
      data: {
        status: input.status,
      },
    });
  }

  async handleFlag(recordId: string, input: HandleFlagInput & { handledBy: string }) {
    const record = await prisma.antiCheatRecord.findUnique({ where: { id: recordId } });
    if (!record) {
      throw new NotFoundError('反作弊记录不存在');
    }

    return prisma.antiCheatRecord.update({
      where: { id: recordId },
      data: {
        isConfirmed: input.isConfirmed,
        handledBy: input.handledBy,
        handledAt: new Date(),
      },
    });
  }

  async listFlags(referralId?: string) {
    const where = referralId ? { referralId } : {};
    return prisma.antiCheatRecord.findMany({
      where,
      include: {
        referral: {
          select: {
            id: true,
            referralCode: true,
            candidateName: true,
            candidateEmail: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const antiCheatService = new AntiCheatService();

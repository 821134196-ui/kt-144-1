import { nanoid } from 'nanoid';
import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError } from '../../../shared/errors/AppError';
import { ReferralStage, ReferralStatus, STAGE_REWARD_TRIGGERS, RewardTriggerStage } from '../../../shared/types/enums';
import type { SubmitReferralInput, UpdateStageInput, ListReferralInput } from './dto/referral.dto';
import { rewardEngineService } from '../../reward/services/reward-engine.service';

const STAGE_TRANSITIONS: Record<ReferralStage, ReferralStage[]> = {
  [ReferralStage.SUBMITTED]: [ReferralStage.SCREENING, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.SCREENING]: [ReferralStage.RESUME_PASSED, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.RESUME_PASSED]: [ReferralStage.INTERVIEW_SCHEDULED, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.INTERVIEW_SCHEDULED]: [ReferralStage.INTERVIEW_PASSED, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.INTERVIEW_PASSED]: [ReferralStage.OFFER_SENT, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.OFFER_SENT]: [ReferralStage.HIRED, ReferralStage.REJECTED, ReferralStage.WITHDRAWN],
  [ReferralStage.HIRED]: [ReferralStage.PROBATION_PASSED, ReferralStage.WITHDRAWN],
  [ReferralStage.PROBATION_PASSED]: [],
  [ReferralStage.REJECTED]: [],
  [ReferralStage.WITHDRAWN]: [],
};

export class ReferralService {
  async submitReferral(input: SubmitReferralInput & { referrerId: string }) {
    const position = await prisma.referralPosition.findUnique({
      where: { id: input.positionId },
      include: { rewardRule: true },
    });
    if (!position) {
      throw new NotFoundError('职位不存在');
    }
    if (position.status !== ReferralStatus.ACTIVE) {
      throw new BadRequestError('该职位当前不接受内推', 'POSITION_NOT_ACTIVE');
    }
    if (position.filledCount >= position.totalQuota) {
      throw new BadRequestError('该职位内推名额已满', 'POSITION_QUOTA_FULL');
    }
    const now = new Date();
    if (now < position.validFrom || now > position.validUntil) {
      throw new BadRequestError('该职位已过内推有效期', 'POSITION_EXPIRED');
    }

    const referralCode = `REF-${nanoid(10).toUpperCase()}`;

    const referral = await prisma.referral.create({
      data: {
        referralCode,
        positionId: input.positionId,
        referrerId: input.referrerId,
        candidateName: input.candidateName,
        candidateEmail: input.candidateEmail,
        candidatePhone: input.candidatePhone,
        candidateIdCard: input.candidateIdCard,
        resumeUrl: input.resumeUrl,
        relationship: input.relationship,
        description: input.description,
        currentStage: ReferralStage.SUBMITTED,
        antiCheatFlags: [],
      },
      include: {
        position: true,
        referrer: { select: { id: true, name: true, email: true, department: true } },
      },
    });

    await prisma.stageHistory.create({
      data: {
        referralId: referral.id,
        toStage: ReferralStage.SUBMITTED,
        operatorId: input.referrerId,
      },
    });

    await prisma.positionStats.update({
      where: { positionId: input.positionId },
      data: { referralCount: { increment: 1 } },
    });

    logger.info({ referralId: referral.id, referralCode }, '推荐提交成功');
    return referral;
  }

  async getReferral(id: string) {
    const referral = await prisma.referral.findUnique({
      where: { id },
      include: {
        position: true,
        referrer: { select: { id: true, name: true, email: true, department: true } },
        stageHistory: { orderBy: { createdAt: 'asc' } },
        rewards: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }
    return referral;
  }

  async listReferrals(input: ListReferralInput) {
    const { page, pageSize, currentStage, positionId, referrerId, hrAssigneeId, isDuplicate, keyword } = input;
    const skip = (page - 1) * pageSize;

    const where: Record<string, unknown> = {};
    if (currentStage) where.currentStage = currentStage;
    if (positionId) where.positionId = positionId;
    if (referrerId) where.referrerId = referrerId;
    if (hrAssigneeId) where.hrAssigneeId = hrAssigneeId;
    if (isDuplicate !== undefined) where.isDuplicate = isDuplicate;
    if (keyword) {
      where.OR = [
        { candidateName: { contains: keyword, mode: 'insensitive' } },
        { candidateEmail: { contains: keyword, mode: 'insensitive' } },
        { referralCode: { contains: keyword, mode: 'insensitive' } },
      ];
    }

    const [referrals, total] = await Promise.all([
      prisma.referral.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          position: { select: { id: true, title: true, department: true } },
          referrer: { select: { id: true, name: true, department: true } },
        },
      }),
      prisma.referral.count({ where }),
    ]);

    return { referrals, total, page, pageSize };
  }

  async updateStage(id: string, input: UpdateStageInput & { operatorId: string }) {
    const referral = await prisma.referral.findUnique({
      where: { id },
      include: { position: { include: { rewardRule: true } } },
    });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }

    const allowedTransitions = STAGE_TRANSITIONS[referral.currentStage];
    if (!allowedTransitions.includes(input.toStage)) {
      throw new BadRequestError(
        `无法从 ${referral.currentStage} 流转到 ${input.toStage}`,
        'INVALID_STAGE_TRANSITION',
      );
    }

    const updated = await prisma.referral.update({
      where: { id },
      data: { currentStage: input.toStage },
      include: {
        position: true,
        referrer: true,
        rewards: true,
      },
    });

    await prisma.stageHistory.create({
      data: {
        referralId: id,
        fromStage: referral.currentStage,
        toStage: input.toStage,
        operatorId: input.operatorId,
        remark: input.remark,
      },
    });

    if (STAGE_REWARD_TRIGGERS.includes(input.toStage as RewardTriggerStage)) {
      try {
        await rewardEngineService.triggerStageReward(id, input.toStage as RewardTriggerStage, input.operatorId);
        logger.info({ referralId: id, stage: input.toStage }, '阶段奖励触发成功');
      } catch (err) {
        logger.error({ err, referralId: id, stage: input.toStage }, '阶段奖励触发失败');
      }
    }

    if (input.toStage === ReferralStage.HIRED) {
      try {
        await prisma.positionStats.update({
          where: { positionId: referral.positionId },
          data: { hireCount: { increment: 1 } },
        });
      } catch {
        // ignore stats error
      }
    }

    logger.info({ referralId: id, from: referral.currentStage, to: input.toStage }, '推荐阶段更新成功');
    return updated;
  }

  async assignHr(id: string, hrAssigneeId: string) {
    const referral = await prisma.referral.findUnique({ where: { id } });
    if (!referral) {
      throw new NotFoundError('推荐记录不存在');
    }

    const hr = await prisma.user.findUnique({ where: { id: hrAssigneeId } });
    if (!hr) {
      throw new NotFoundError('HR用户不存在');
    }

    return prisma.referral.update({
      where: { id },
      data: { hrAssigneeId },
    });
  }

  async withdrawReferral(id: string, { operatorId, remark }: { operatorId: string; remark?: string }) {
    return this.updateStage(id, { toStage: ReferralStage.WITHDRAWN, operatorId, remark });
  }

  async rejectReferral(id: string, { operatorId, remark }: { operatorId: string; remark?: string }) {
    return this.updateStage(id, { toStage: ReferralStage.REJECTED, operatorId, remark });
  }
}

export const referralService = new ReferralService();

import { v4 as uuidv4 } from 'uuid';
import { addDays } from 'date-fns';
import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError, ConflictError } from '../../../shared/errors/AppError';
import { ReferralStage, RewardTriggerStage, RewardStatus, STAGE_REWARD_TRIGGERS } from '../../../shared/types/enums';
import { rewardRuleService } from './reward-rule.service';

export interface StageRewardCalculation {
  stage: ReferralStage;
  baseAmount: number;
  tierMultiplier: number;
  tierBonus: number;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
}

export class RewardEngineService {
  async triggerStageReward(
    referralId: string,
    stage: RewardTriggerStage,
    operatorId: string,
  ) {
    if (!STAGE_REWARD_TRIGGERS.includes(stage)) {
      throw new BadRequestError('该阶段不触发奖励');
    }

    return prisma.$transaction(async (tx) => {
      const referral = await tx.referral.findUnique({
        where: { id: referralId },
        include: {
          position: true,
          referrer: true,
          rewards: true,
        },
      });
      if (!referral) {
        throw new NotFoundError('推荐记录不存在');
      }

      const existingReward = await tx.reward.findFirst({
        where: { referralId, stage },
      });
      if (existingReward) {
        throw new ConflictError('该阶段奖励已发放，请勿重复操作', 'REWARD_ALREADY_EXISTS');
      }

      const rule = await rewardRuleService.getRuleForPosition(referral.positionId);

      const stageRule = rule.rules.find(
        (r) => r.stage === stage && r.isEnabled,
      );
      if (!stageRule) {
        logger.info({ referralId, stage }, '该阶段未配置奖励规则，跳过');
        return null;
      }

      const { tierMultiplier, tierBonus } = await this.calculateTier(
        tx,
        referral.referrerId,
        referral.positionId,
        rule.tieredRewards,
      );

      const baseAmount = stageRule.percentage
        ? Number(referral.position.baseRewardAmount) * Number(stageRule.percentage)
        : Number(stageRule.amount);

      const grossAmount = baseAmount * tierMultiplier + tierBonus;
      const taxAmount = grossAmount * Number(rule.taxRate);
      const netAmount = grossAmount - taxAmount;

      const positionCapExceeded = await this.checkPositionCap(
        tx,
        referral.referrerId,
        referral.positionId,
        Number(rule.samePositionCap),
        netAmount,
      );
      if (positionCapExceeded) {
        logger.warn({ referralId, positionId: referral.positionId }, '同岗位奖励已达上限');
        throw new BadRequestError('同岗位奖励已达上限', 'POSITION_CAP_EXCEEDED');
      }

      const idempotencyKey = `reward-${referralId}-${stage}`;

      const frozenUntil = rule.freezeDays > 0 ? addDays(new Date(), rule.freezeDays) : null;

      const reward = await tx.reward.create({
        data: {
          idempotencyKey,
          referralId,
          recipientId: referral.referrerId,
          ruleId: rule.id,
          stage,
          baseAmount,
          tierMultiplier,
          tierBonus,
          grossAmount,
          taxAmount,
          netAmount,
          status: frozenUntil ? RewardStatus.FROZEN : RewardStatus.PENDING,
          frozenUntil,
        },
      });

      logger.info(
        { rewardId: reward.id, referralId, stage, netAmount },
        '阶段奖励生成成功',
      );

      return reward;
    });
  }

  private async calculateTier(
    tx: typeof prisma,
    referrerId: string,
    positionId: string,
    tieredRewards: { minCount: number; maxCount: number | null; multiplier: string; bonusAmount: string | null }[],
  ) {
    if (!tieredRewards || tieredRewards.length === 0) {
      return { tierMultiplier: 1, tierBonus: 0 };
    }

    const successfulCount = await tx.referral.count({
      where: {
        referrerId,
        positionId,
        currentStage: {
          in: [
            ReferralStage.RESUME_PASSED,
            ReferralStage.INTERVIEW_PASSED,
            ReferralStage.HIRED,
            ReferralStage.PROBATION_PASSED,
          ],
        },
      },
    });

    const currentCount = successfulCount + 1;

    for (const tier of tieredRewards.sort((a, b) => b.minCount - a.minCount)) {
      if (
        currentCount >= tier.minCount &&
        (tier.maxCount === null || currentCount <= tier.maxCount)
      ) {
        return {
          tierMultiplier: Number(tier.multiplier),
          tierBonus: tier.bonusAmount ? Number(tier.bonusAmount) : 0,
        };
      }
    }

    return { tierMultiplier: 1, tierBonus: 0 };
  }

  private async checkPositionCap(
    tx: typeof prisma,
    referrerId: string,
    positionId: string,
    capAmount: number,
    newAmount: number,
  ): Promise<boolean> {
    if (capAmount <= 0) return false;

    const aggregate = await tx.reward.aggregate({
      where: {
        recipientId: referrerId,
        referral: { positionId },
        status: {
          in: [RewardStatus.FROZEN, RewardStatus.PENDING, RewardStatus.PAID, RewardStatus.APPEALING],
        },
      },
      _sum: { netAmount: true },
    });

    const currentTotal = Number(aggregate._sum.netAmount || 0);
    return currentTotal + newAmount > capAmount;
  }

  async calculateStageRewards(positionId: string): Promise<StageRewardCalculation[]> {
    const rule = await rewardRuleService.getRuleForPosition(positionId);
    const position = await prisma.referralPosition.findUnique({ where: { id: positionId } });
    if (!position) {
      throw new NotFoundError('职位不存在');
    }

    const results: StageRewardCalculation[] = [];

    for (const stageRule of rule.rules.filter((r) => r.isEnabled && STAGE_REWARD_TRIGGERS.includes(r.stage as RewardTriggerStage))) {
      const baseAmount = stageRule.percentage
        ? Number(position.baseRewardAmount) * Number(stageRule.percentage)
        : Number(stageRule.amount);

      const grossAmount = baseAmount;
      const taxAmount = grossAmount * Number(rule.taxRate);

      results.push({
        stage: stageRule.stage,
        baseAmount,
        tierMultiplier: 1,
        tierBonus: 0,
        grossAmount,
        taxAmount,
        netAmount: grossAmount - taxAmount,
      });
    }

    return results.sort((a, b) => {
      const stageOrder = STAGE_REWARD_TRIGGERS;
      return stageOrder.indexOf(a.stage as RewardTriggerStage) - stageOrder.indexOf(b.stage as RewardTriggerStage);
    });
  }

  async unfreezeExpiredRewards() {
    const now = new Date();
    const rewards = await prisma.reward.findMany({
      where: {
        status: RewardStatus.FROZEN,
        frozenUntil: { lte: now },
      },
    });

    if (rewards.length === 0) return 0;

    const result = await prisma.reward.updateMany({
      where: {
        id: { in: rewards.map((r) => r.id) },
      },
      data: {
        status: RewardStatus.PENDING,
        frozenUntil: null,
      },
    });

    logger.info({ count: result.count }, '冻结奖励解冻完成');
    return result.count;
  }

  generateIdempotencyKey(referralId: string, stage: string): string {
    return `reward-${referralId}-${stage}-${uuidv4().slice(0, 8)}`;
  }
}

export const rewardEngineService = new RewardEngineService();

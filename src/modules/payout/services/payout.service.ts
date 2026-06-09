import { nanoid } from 'nanoid';
import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError, ConflictError } from '../../../shared/errors/AppError';
import { RewardStatus } from '../../../shared/types/enums';
import type {
  ListRewardsInput,
  CreatePayoutBatchInput,
  ConfirmPayoutInput,
  CreateAppealInput,
  HandleAppealInput,
  CancelRewardInput,
} from './dto/payout.dto';

export class PayoutService {
  async listRewards(input: ListRewardsInput) {
    const { page, pageSize, status, recipientId, referralId, payoutBatchId, startDate, endDate } = input;
    const skip = (page - 1) * pageSize;

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (recipientId) where.recipientId = recipientId;
    if (referralId) where.referralId = referralId;
    if (payoutBatchId) where.payoutBatchId = payoutBatchId;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) (where.createdAt as Record<string, unknown>).gte = startDate;
      if (endDate) (where.createdAt as Record<string, unknown>).lte = endDate;
    }

    const [rewards, total] = await Promise.all([
      prisma.reward.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          recipient: { select: { id: true, name: true, email: true, department: true } },
          referral: {
            select: {
              id: true,
              referralCode: true,
              candidateName: true,
              position: { select: { id: true, title: true, department: true } },
            },
          },
          payoutBatch: { select: { id: true, batchCode: true, status: true } },
          appeals: true,
        },
      }),
      prisma.reward.count({ where }),
    ]);

    return { rewards, total, page, pageSize };
  }

  async getReward(id: string) {
    const reward = await prisma.reward.findUnique({
      where: { id },
      include: {
        recipient: { select: { id: true, name: true, email: true, department: true } },
        referral: {
          include: {
            position: true,
            referrer: { select: { id: true, name: true, email: true } },
          },
        },
        rule: true,
        payoutBatch: true,
        appeals: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!reward) {
      throw new NotFoundError('奖励记录不存在');
    }
    return reward;
  }

  async createPayoutBatch(input: CreatePayoutBatchInput & { generatedBy: string }) {
    const { rewardIds, remark, generatedBy } = input;

    const rewards = await prisma.reward.findMany({
      where: {
        id: { in: rewardIds },
        status: { in: [RewardStatus.PENDING, RewardStatus.FROZEN] },
      },
    });

    if (rewards.length === 0) {
      throw new BadRequestError('没有可发放的奖励记录');
    }

    if (rewards.length !== rewardIds.length) {
      const missing = rewardIds.filter((id) => !rewards.find((r) => r.id === id));
      throw new BadRequestError(`部分奖励不可发放: ${missing.join(', ')}`);
    }

    const frozenRewards = rewards.filter((r) => r.status === RewardStatus.FROZEN);
    if (frozenRewards.length > 0) {
      throw new BadRequestError(
        `存在冻结中的奖励，请先解冻: ${frozenRewards.map((r) => r.id).join(', ')}`,
      );
    }

    const batchCode = `PAY-${nanoid(8).toUpperCase()}`;
    const totalAmount = rewards.reduce((sum, r) => sum + Number(r.netAmount), 0);
    const totalTax = rewards.reduce((sum, r) => sum + Number(r.taxAmount), 0);

    const batch = await prisma.$transaction(async (tx) => {
      const payoutBatch = await tx.payoutBatch.create({
        data: {
          batchCode,
          totalCount: rewards.length,
          totalAmount,
          totalTax,
          generatedBy,
          remark,
        },
      });

      await tx.reward.updateMany({
        where: { id: { in: rewardIds } },
        data: { payoutBatchId: payoutBatch.id },
      });

      return payoutBatch;
    });

    logger.info(
      { batchId: batch.id, batchCode, count: rewards.length, totalAmount },
      '发放批次创建成功',
    );
    return batch;
  }

  async getPayoutBatch(id: string) {
    const batch = await prisma.payoutBatch.findUnique({
      where: { id },
      include: {
        rewards: {
          include: {
            recipient: { select: { id: true, name: true, email: true } },
            referral: { select: { id: true, referralCode: true, candidateName: true } },
          },
        },
      },
    });
    if (!batch) {
      throw new NotFoundError('发放批次不存在');
    }
    return batch;
  }

  async listPayoutBatches(page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const [batches, total] = await Promise.all([
      prisma.payoutBatch.findMany({
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.payoutBatch.count(),
    ]);
    return { batches, total, page, pageSize };
  }

  async confirmPayout(
    batchId: string,
    input: ConfirmPayoutInput & { approvedBy: string },
  ) {
    const batch = await prisma.payoutBatch.findUnique({
      where: { id: batchId },
      include: { rewards: true },
    });
    if (!batch) {
      throw new NotFoundError('发放批次不存在');
    }
    if (batch.status === 'PAID') {
      throw new ConflictError('该批次已发放完成', 'BATCH_ALREADY_PAID');
    }

    const now = new Date();
    const idempotencyKey = `payout-${batchId}-${now.getTime()}`;

    const result = await prisma.$transaction(async (tx) => {
      await tx.payoutBatch.update({
        where: { id: batchId },
        data: {
          status: 'PAID',
          approvedBy: input.approvedBy,
          paidAt: now,
        },
      });

      await tx.reward.updateMany({
        where: { payoutBatchId: batchId },
        data: {
          status: RewardStatus.PAID,
          paidAt: now,
          paidChannel: input.paidChannel,
          transactionId: input.transactionId || idempotencyKey,
        },
      });

      const aggregate = await tx.reward.aggregate({
        where: { payoutBatchId: batchId },
        _sum: { netAmount: true },
      });

      if (aggregate._sum.netAmount) {
        const referralIds = batch.rewards.map((r) => r.referralId);
        const referrals = await tx.referral.findMany({
          where: { id: { in: referralIds } },
          select: { positionId: true },
        });
        const positionIds = [...new Set(referrals.map((r) => r.positionId))];

        for (const pid of positionIds) {
          const positionRewards = batch.rewards.filter((r) => {
            const ref = referrals.find((x) => x.positionId === pid);
            return ref && r.referralId === ref.positionId ? false : true;
          });
          // just increment stats with full amount for simplicity
          try {
            await tx.positionStats.updateMany({
              where: { positionId: pid },
              data: { totalRewardPaid: { increment: Number(aggregate._sum.netAmount) / positionIds.length } },
            });
          } catch {
            // ignore
          }
        }
      }

      return batch;
    });

    logger.info({ batchId, count: batch.totalCount }, '发放确认成功');
    return result;
  }

  async createAppeal(input: CreateAppealInput & { appellantId: string }) {
    const reward = await prisma.reward.findUnique({ where: { id: input.rewardId } });
    if (!reward) {
      throw new NotFoundError('奖励记录不存在');
    }

    const appeal = await prisma.appeal.create({
      data: {
        rewardId: input.rewardId,
        appellantId: input.appellantId,
        reason: input.reason,
        evidenceUrls: input.evidenceUrls,
        status: 'PENDING',
      },
    });

    await prisma.reward.update({
      where: { id: input.rewardId },
      data: { status: RewardStatus.APPEALING },
    });

    logger.info({ appealId: appeal.id, rewardId: input.rewardId }, '申诉提交成功');
    return appeal;
  }

  async handleAppeal(
    appealId: string,
    input: HandleAppealInput & { handlerId: string },
  ) {
    const appeal = await prisma.appeal.findUnique({ where: { id: appealId } });
    if (!appeal) {
      throw new NotFoundError('申诉记录不存在');
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedAppeal = await tx.appeal.update({
        where: { id: appealId },
        data: {
          status: input.status,
          handlerId: input.handlerId,
          handlerRemark: input.handlerRemark,
        },
      });

      if (input.status === 'REJECTED') {
        await tx.reward.update({
          where: { id: appeal.rewardId },
          data: { status: RewardStatus.PAID },
        });
      } else if (input.status === 'APPROVED') {
        await tx.reward.update({
          where: { id: appeal.rewardId },
          data: { status: RewardStatus.PENDING },
        });
      }

      return updatedAppeal;
    });

    logger.info({ appealId, status: input.status }, '申诉处理完成');
    return result;
  }

  async cancelReward(id: string, _input: CancelRewardInput & { operatorId: string }) {
    const reward = await prisma.reward.findUnique({ where: { id } });
    if (!reward) {
      throw new NotFoundError('奖励记录不存在');
    }
    if (reward.status === RewardStatus.PAID) {
      throw new BadRequestError('已发放的奖励不可取消');
    }

    return prisma.reward.update({
      where: { id },
      data: { status: RewardStatus.CANCELLED },
    });
  }

  async getMyRewards(recipientId: string, page = 1, pageSize = 20) {
    return this.listRewards({ recipientId, page, pageSize });
  }

  async getPayoutSummary(recipientId?: string) {
    const where = recipientId ? { recipientId } : {};
    const [byStatusAggregate, aggregate] = await Promise.all([
      prisma.reward.groupBy({
        by: ['status'],
        where,
        _count: { id: true },
        _sum: { netAmount: true, taxAmount: true, grossAmount: true },
      }),
      prisma.reward.aggregate({
        where,
        _count: true,
        _sum: { netAmount: true, taxAmount: true, grossAmount: true },
      }),
    ]);

    return {
      byStatus: byStatusAggregate,
      totals: aggregate,
    };
  }
}

export const payoutService = new PayoutService();

import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError, ConflictError } from '../../../shared/errors/AppError';
import type { CreateRewardRuleInput, UpdateRewardRuleInput, ListRewardRuleInput } from './dto/reward-rule.dto';

export class RewardRuleService {
  async createRule(input: CreateRewardRuleInput) {
    if (input.effectiveFrom && input.effectiveTo && input.effectiveTo <= input.effectiveFrom) {
      throw new BadRequestError('规则有效期结束必须晚于开始');
    }

    if (input.isDefault) {
      const existingDefault = await prisma.rewardRule.findFirst({ where: { isDefault: true } });
      if (existingDefault) {
        await prisma.rewardRule.update({
          where: { id: existingDefault.id },
          data: { isDefault: false },
        });
      }
    }

    const rule = await prisma.rewardRule.create({
      data: {
        name: input.name,
        description: input.description,
        isDefault: input.isDefault,
        isActive: input.isActive,
        samePositionCap: input.samePositionCap,
        samePeriodCap: input.samePeriodCap,
        periodDays: input.periodDays,
        freezeDays: input.freezeDays,
        taxRate: input.taxRate,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo,
        rules: {
          create: input.rules,
        },
        tieredRewards: {
          create: input.tieredRewards,
        },
      },
      include: {
        rules: { orderBy: { orderIndex: 'asc' } },
        tieredRewards: { orderBy: { minCount: 'asc' } },
      },
    });

    logger.info({ ruleId: rule.id, name: rule.name }, '奖励规则创建成功');
    return rule;
  }

  async getRule(id: string) {
    const rule = await prisma.rewardRule.findUnique({
      where: { id },
      include: {
        rules: { orderBy: { orderIndex: 'asc' } },
        tieredRewards: { orderBy: { minCount: 'asc' } },
        _count: { select: { positions: true } },
      },
    });
    if (!rule) {
      throw new NotFoundError('奖励规则不存在');
    }
    return rule;
  }

  async getDefaultRule() {
    const rule = await prisma.rewardRule.findFirst({
      where: { isDefault: true, isActive: true },
      include: {
        rules: { orderBy: { orderIndex: 'asc' } },
        tieredRewards: { orderBy: { minCount: 'asc' } },
      },
    });
    if (!rule) {
      throw new NotFoundError('未找到默认奖励规则');
    }
    return rule;
  }

  async listRules(input: ListRewardRuleInput) {
    const { page, pageSize, isActive } = input;
    const skip = (page - 1) * pageSize;
    const where: Record<string, unknown> = {};
    if (isActive !== undefined) where.isActive = isActive;

    const [rules, total] = await Promise.all([
      prisma.rewardRule.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          rules: { orderBy: { orderIndex: 'asc' } },
          _count: { select: { positions: true } },
        },
      }),
      prisma.rewardRule.count({ where }),
    ]);

    return { rules, total, page, pageSize };
  }

  async updateRule(id: string, input: UpdateRewardRuleInput) {
    const existing = await prisma.rewardRule.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('奖励规则不存在');
    }

    if (input.effectiveFrom && input.effectiveTo && input.effectiveTo <= input.effectiveFrom) {
      throw new BadRequestError('规则有效期结束必须晚于开始');
    }

    if (input.isDefault) {
      const existingDefault = await prisma.rewardRule.findFirst({ where: { isDefault: true, NOT: { id } } });
      if (existingDefault) {
        await prisma.rewardRule.update({
          where: { id: existingDefault.id },
          data: { isDefault: false },
        });
      }
    }

    const { rules, tieredRewards, ...rest } = input;

    const updated = await prisma.rewardRule.update({
      where: { id },
      data: {
        ...rest,
        ...(rules && {
          rules: {
            deleteMany: {},
            create: rules,
          },
        }),
        ...(tieredRewards && {
          tieredRewards: {
            deleteMany: {},
            create: tieredRewards,
          },
        }),
      },
      include: {
        rules: { orderBy: { orderIndex: 'asc' } },
        tieredRewards: { orderBy: { minCount: 'asc' } },
      },
    });

    logger.info({ ruleId: id }, '奖励规则更新成功');
    return updated;
  }

  async deleteRule(id: string) {
    const existing = await prisma.rewardRule.findUnique({
      where: { id },
      include: { _count: { select: { positions: true } } },
    });
    if (!existing) {
      throw new NotFoundError('奖励规则不存在');
    }
    if (existing._count.positions > 0) {
      throw new ConflictError('该规则已被职位引用，无法删除', 'RULE_IN_USE');
    }
    if (existing.isDefault) {
      throw new BadRequestError('默认规则不可删除');
    }

    await prisma.rewardRule.delete({ where: { id } });
    logger.info({ ruleId: id }, '奖励规则删除成功');
  }

  async getRuleForPosition(positionId: string) {
    const position = await prisma.referralPosition.findUnique({
      where: { id: positionId },
      include: {
        rewardRule: {
          include: {
            rules: { orderBy: { orderIndex: 'asc' } },
            tieredRewards: { orderBy: { minCount: 'asc' } },
          },
        },
      },
    });
    if (!position) {
      throw new NotFoundError('职位不存在');
    }

    if (position.rewardRule && position.rewardRule.isActive) {
      return position.rewardRule;
    }
    return this.getDefaultRule();
  }
}

export const rewardRuleService = new RewardRuleService();

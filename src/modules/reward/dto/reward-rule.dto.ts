import { z } from 'zod';
import { ReferralStage } from '../../../shared/types/enums';

const stageRuleSchema = z.object({
  stage: z.nativeEnum(ReferralStage),
  amount: z.coerce.number().min(0, '金额不能为负数'),
  percentage: z.coerce.number().min(0).max(1).optional(),
  orderIndex: z.coerce.number().int().default(0),
  isEnabled: z.boolean().default(true),
});

const tieredRewardSchema = z.object({
  minCount: z.coerce.number().int().min(0),
  maxCount: z.coerce.number().int().min(0).optional(),
  multiplier: z.coerce.number().min(0),
  bonusAmount: z.coerce.number().min(0).optional(),
});

export const createRewardRuleSchema = z.object({
  name: z.string().min(1, '规则名称不能为空'),
  description: z.string().optional(),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  rules: z.array(stageRuleSchema).min(1, '至少配置一个阶段规则'),
  tieredRewards: z.array(tieredRewardSchema).default([]),
  samePositionCap: z.coerce.number().min(0, '同岗位奖励上限不能为负数'),
  samePeriodCap: z.coerce.number().min(0).optional(),
  periodDays: z.coerce.number().int().min(1).optional(),
  freezeDays: z.coerce.number().int().min(0).default(30),
  taxRate: z.coerce.number().min(0).max(1, '税率应在0-1之间').default(0.2),
  effectiveFrom: z.coerce.date().optional(),
  effectiveTo: z.coerce.date().optional(),
});

export const updateRewardRuleSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  rules: z.array(stageRuleSchema).optional(),
  tieredRewards: z.array(tieredRewardSchema).optional(),
  samePositionCap: z.coerce.number().min(0).optional(),
  samePeriodCap: z.coerce.number().min(0).optional(),
  periodDays: z.coerce.number().int().min(1).optional(),
  freezeDays: z.coerce.number().int().min(0).optional(),
  taxRate: z.coerce.number().min(0).max(1).optional(),
  effectiveFrom: z.coerce.date().optional(),
  effectiveTo: z.coerce.date().optional(),
});

export const listRewardRuleSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  isActive: z.coerce.boolean().optional(),
});

export type CreateRewardRuleInput = z.infer<typeof createRewardRuleSchema>;
export type UpdateRewardRuleInput = z.infer<typeof updateRewardRuleSchema>;
export type ListRewardRuleInput = z.infer<typeof listRewardRuleSchema>;
export type StageRuleInput = z.infer<typeof stageRuleSchema>;
export type TieredRewardInput = z.infer<typeof tieredRewardSchema>;

import { z } from 'zod';
import { ReferralStatus } from '../../../shared/types/enums';

export const createPositionSchema = z.object({
  positionCode: z.string().min(1, '职位编码不能为空'),
  title: z.string().min(1, '职位名称不能为空'),
  department: z.string().min(1, '部门不能为空'),
  description: z.string().optional(),
  requirements: z.string().optional(),
  baseRewardAmount: z.coerce.number().positive('基础赏金必须为正数'),
  maxRewardAmount: z.coerce.number().positive('最高赏金必须为正数'),
  totalQuota: z.coerce.number().int().positive('内推名额必须为正整数'),
  validFrom: z.coerce.date(),
  validUntil: z.coerce.date(),
  cooldownDays: z.coerce.number().int().min(0).default(180),
  rewardRuleId: z.string().optional(),
  isUrgent: z.boolean().default(false),
  priority: z.coerce.number().int().default(0),
  tags: z.array(z.string()).default([]),
});

export const updatePositionSchema = z.object({
  title: z.string().optional(),
  department: z.string().optional(),
  description: z.string().optional(),
  requirements: z.string().optional(),
  baseRewardAmount: z.coerce.number().positive().optional(),
  maxRewardAmount: z.coerce.number().positive().optional(),
  totalQuota: z.coerce.number().int().positive().optional(),
  status: z.nativeEnum(ReferralStatus).optional(),
  validFrom: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  cooldownDays: z.coerce.number().int().min(0).optional(),
  rewardRuleId: z.string().optional(),
  isUrgent: z.boolean().optional(),
  priority: z.coerce.number().int().optional(),
  tags: z.array(z.string()).optional(),
});

export const listPositionSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(ReferralStatus).optional(),
  department: z.string().optional(),
  isUrgent: z.coerce.boolean().optional(),
  keyword: z.string().optional(),
  sortBy: z.enum(['createdAt', 'priority', 'validUntil', 'baseRewardAmount']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CreatePositionInput = z.infer<typeof createPositionSchema>;
export type UpdatePositionInput = z.infer<typeof updatePositionSchema>;
export type ListPositionInput = z.infer<typeof listPositionSchema>;

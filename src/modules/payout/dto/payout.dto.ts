import { z } from 'zod';
import { RewardStatus } from '../../../shared/types/enums';

export const listRewardsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(RewardStatus).optional(),
  recipientId: z.string().optional(),
  referralId: z.string().optional(),
  payoutBatchId: z.string().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

export const createPayoutBatchSchema = z.object({
  rewardIds: z.array(z.string()).min(1, '至少选择一条奖励记录'),
  remark: z.string().optional(),
});

export const confirmPayoutSchema = z.object({
  paidChannel: z.string().optional(),
  transactionId: z.string().optional(),
});

export const createAppealSchema = z.object({
  rewardId: z.string().min(1),
  reason: z.string().min(1, '申诉原因不能为空'),
  evidenceUrls: z.array(z.string().url()).default([]),
});

export const handleAppealSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'PENDING']),
  handlerRemark: z.string().optional(),
});

export const cancelRewardSchema = z.object({
  reason: z.string().optional(),
});

export type ListRewardsInput = z.infer<typeof listRewardsSchema>;
export type CreatePayoutBatchInput = z.infer<typeof createPayoutBatchSchema>;
export type ConfirmPayoutInput = z.infer<typeof confirmPayoutSchema>;
export type CreateAppealInput = z.infer<typeof createAppealSchema>;
export type HandleAppealInput = z.infer<typeof handleAppealSchema>;
export type CancelRewardInput = z.infer<typeof cancelRewardSchema>;

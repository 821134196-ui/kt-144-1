import { z } from 'zod';

export const createWebhookEndpointSchema = z.object({
  name: z.string().min(1, '名称不能为空'),
  url: z.string().url('URL格式不正确'),
  secret: z.string().min(8, '密钥至少8位'),
  events: z.array(z.string()).min(1, '至少选择一个事件类型'),
  isActive: z.boolean().default(true),
});

export const updateWebhookEndpointSchema = z.object({
  name: z.string().optional(),
  url: z.string().url().optional(),
  secret: z.string().min(8).optional(),
  events: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const atsSyncPositionSchema = z.object({
  externalId: z.string().min(1),
  title: z.string().min(1),
  department: z.string().min(1),
  description: z.string().optional(),
  location: z.string().optional(),
  baseRewardAmount: z.coerce.number().min(0).default(1000),
  totalQuota: z.coerce.number().int().positive().default(5),
  validDays: z.coerce.number().int().positive().default(30),
});

export const atsSyncCandidateSchema = z.object({
  externalId: z.string().min(1),
  positionExternalId: z.string().min(1),
  candidateName: z.string().min(1),
  candidateEmail: z.string().email(),
  candidatePhone: z.string().optional(),
  resumeUrl: z.string().url().optional(),
  stage: z.string().optional(),
  referrerEmployeeId: z.string().optional(),
});

export type CreateWebhookEndpointInput = z.infer<typeof createWebhookEndpointSchema>;
export type UpdateWebhookEndpointInput = z.infer<typeof updateWebhookEndpointSchema>;
export type AtsSyncPositionInput = z.infer<typeof atsSyncPositionSchema>;
export type AtsSyncCandidateInput = z.infer<typeof atsSyncCandidateSchema>;

export const WEBHOOK_EVENTS = [
  'referral.submitted',
  'referral.stage_changed',
  'referral.rejected',
  'reward.created',
  'reward.paid',
  'reward.appealed',
  'payout.batch_created',
  'payout.batch_confirmed',
  'anticheat.flagged',
] as const;

export type WebhookEvent = typeof WEBHOOK_EVENTS[number];

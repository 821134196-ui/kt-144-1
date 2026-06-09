import { z } from 'zod';
import { ReferralStage } from '../../../shared/types/enums';

export const submitReferralSchema = z.object({
  positionId: z.string().min(1, '职位ID不能为空'),
  candidateName: z.string().min(1, '候选人姓名不能为空'),
  candidateEmail: z.string().email('候选人邮箱格式不正确'),
  candidatePhone: z.string().optional(),
  candidateIdCard: z.string().optional(),
  resumeUrl: z.string().url().optional(),
  relationship: z.string().optional(),
  description: z.string().optional(),
});

export const updateStageSchema = z.object({
  toStage: z.nativeEnum(ReferralStage),
  remark: z.string().optional(),
});

export const assignHrSchema = z.object({
  hrAssigneeId: z.string().min(1),
});

export const listReferralSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  currentStage: z.nativeEnum(ReferralStage).optional(),
  positionId: z.string().optional(),
  referrerId: z.string().optional(),
  hrAssigneeId: z.string().optional(),
  isDuplicate: z.coerce.boolean().optional(),
  keyword: z.string().optional(),
});

export type SubmitReferralInput = z.infer<typeof submitReferralSchema>;
export type UpdateStageInput = z.infer<typeof updateStageSchema>;
export type AssignHrInput = z.infer<typeof assignHrSchema>;
export type ListReferralInput = z.infer<typeof listReferralSchema>;

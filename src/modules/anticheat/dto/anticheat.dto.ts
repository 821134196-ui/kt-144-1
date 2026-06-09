import { z } from 'zod';
import { AntiCheatFlag, ResumeMergeStatus } from '../../../shared/types/enums';

export const checkAntiCheatSchema = z.object({
  referralId: z.string().min(1),
});

export const handleFlagSchema = z.object({
  isConfirmed: z.boolean(),
  handlerRemark: z.string().optional(),
});

export const mergeResumeSchema = z.object({
  primaryId: z.string().min(1),
  duplicateIds: z.array(z.string()).min(1),
});

export const resolveMergeSchema = z.object({
  status: z.nativeEnum(ResumeMergeStatus),
  handlerRemark: z.string().optional(),
});

export const findDuplicatesSchema = z.object({
  candidateName: z.string().optional(),
  candidateEmail: z.string().optional(),
  candidatePhone: z.string().optional(),
  candidateIdCard: z.string().optional(),
  threshold: z.coerce.number().min(0).max(1).default(0.7),
});

export type CheckAntiCheatInput = z.infer<typeof checkAntiCheatSchema>;
export type HandleFlagInput = z.infer<typeof handleFlagSchema>;
export type MergeResumeInput = z.infer<typeof mergeResumeSchema>;
export type ResolveMergeInput = z.infer<typeof resolveMergeSchema>;
export type FindDuplicatesInput = z.infer<typeof findDuplicatesSchema>;

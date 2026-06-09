import { z } from 'zod';

export const conversionStatsSchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  department: z.string().optional(),
});

export const departmentRankingSchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const positionRankingSchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const costAnalysisSchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  groupBy: z.enum(['department', 'position', 'month']).default('department'),
});

export type ConversionStatsInput = z.infer<typeof conversionStatsSchema>;
export type DepartmentRankingInput = z.infer<typeof departmentRankingSchema>;
export type PositionRankingInput = z.infer<typeof positionRankingSchema>;
export type CostAnalysisInput = z.infer<typeof costAnalysisSchema>;

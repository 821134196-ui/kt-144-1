import { Request, Response, NextFunction } from 'express';
import { analyticsService } from '../services/analytics.service';
import { success } from '../../../shared/utils/response';
import {
  conversionStatsSchema,
  departmentRankingSchema,
  positionRankingSchema,
  costAnalysisSchema,
} from '../dto/analytics.dto';

export class AnalyticsController {
  async getOverview(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await analyticsService.getOverviewStats();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getConversionFunnel(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = conversionStatsSchema.parse(req.query);
      const result = await analyticsService.getConversionFunnel(validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getDepartmentRanking(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = departmentRankingSchema.parse(req.query);
      const result = await analyticsService.getDepartmentRanking(validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getPositionRanking(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = positionRankingSchema.parse(req.query);
      const result = await analyticsService.getPositionRanking(validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getCostAnalysis(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = costAnalysisSchema.parse(req.query);
      const result = await analyticsService.getCostAnalysis(validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const analyticsController = new AnalyticsController();

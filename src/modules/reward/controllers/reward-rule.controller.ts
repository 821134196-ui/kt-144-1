import { Request, Response, NextFunction } from 'express';
import { rewardRuleService } from '../services/reward-rule.service';
import { rewardEngineService } from '../services/reward-engine.service';
import { success, successWithPagination } from '../../../shared/utils/response';
import { createRewardRuleSchema, updateRewardRuleSchema, listRewardRuleSchema } from '../dto/reward-rule.dto';

export class RewardRuleController {
  async createRule(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createRewardRuleSchema.parse(req.body);
      const result = await rewardRuleService.createRule(validated);
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async getRule(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await rewardRuleService.getRule(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getDefaultRule(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await rewardRuleService.getDefaultRule();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async listRules(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = listRewardRuleSchema.parse(req.query);
      const { rules, total, page, pageSize } = await rewardRuleService.listRules(validated);
      successWithPagination(res, rules, { total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }

  async updateRule(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = updateRewardRuleSchema.parse(req.body);
      const result = await rewardRuleService.updateRule(req.params.id, validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async deleteRule(req: Request, res: Response, next: NextFunction) {
    try {
      await rewardRuleService.deleteRule(req.params.id);
      success(res, null, 204);
    } catch (err) {
      next(err);
    }
  }

  async calculateStageRewards(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await rewardEngineService.calculateStageRewards(req.params.positionId);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const rewardRuleController = new RewardRuleController();

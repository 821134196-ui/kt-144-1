import { Request, Response, NextFunction } from 'express';
import { payoutService } from '../services/payout.service';
import { success, successWithPagination } from '../../../shared/utils/response';
import {
  listRewardsSchema,
  createPayoutBatchSchema,
  confirmPayoutSchema,
  createAppealSchema,
  handleAppealSchema,
  cancelRewardSchema,
} from '../dto/payout.dto';

export class PayoutController {
  async listRewards(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = listRewardsSchema.parse(req.query);
      const { rewards, total, page, pageSize } = await payoutService.listRewards(validated);
      successWithPagination(res, rewards, { total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }

  async getReward(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await payoutService.getReward(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async createPayoutBatch(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createPayoutBatchSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await payoutService.createPayoutBatch({ ...validated, generatedBy: currentUserId });
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async getPayoutBatch(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await payoutService.getPayoutBatch(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async listPayoutBatches(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page) || 1;
      const pageSize = Number(req.query.pageSize) || 20;
      const { batches, total } = await payoutService.listPayoutBatches(page, pageSize);
      successWithPagination(res, batches, { total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }

  async confirmPayout(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = confirmPayoutSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await payoutService.confirmPayout(req.params.id, {
        ...validated,
        approvedBy: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async createAppeal(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createAppealSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await payoutService.createAppeal({ ...validated, appellantId: currentUserId });
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async handleAppeal(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = handleAppealSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await payoutService.handleAppeal(req.params.id, {
        ...validated,
        handlerId: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async cancelReward(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = cancelRewardSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await payoutService.cancelReward(req.params.id, {
        ...validated,
        operatorId: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getPayoutSummary(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await payoutService.getPayoutSummary();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const payoutController = new PayoutController();

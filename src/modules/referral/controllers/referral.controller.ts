import { Request, Response, NextFunction } from 'express';
import { referralService } from '../services/referral.service';
import { success, successWithPagination } from '../../../shared/utils/response';
import { submitReferralSchema, updateStageSchema, listReferralSchema, assignHrSchema } from '../dto/referral.dto';

export class ReferralController {
  async submitReferral(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = submitReferralSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || validated.referrerId || 'system';
      const referrerId = validated.referrerId || currentUserId;
      const result = await referralService.submitReferral({ ...validated, referrerId });
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async getReferral(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await referralService.getReferral(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async listReferrals(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = listReferralSchema.parse(req.query);
      const { referrals, total, page, pageSize } = await referralService.listReferrals(validated);
      successWithPagination(res, referrals, { total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }

  async updateStage(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = updateStageSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await referralService.updateStage(req.params.id, { ...validated, operatorId: currentUserId });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async assignHr(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = assignHrSchema.parse(req.body);
      const result = await referralService.assignHr(req.params.id, validated.hrAssigneeId);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const referralController = new ReferralController();

import { Request, Response, NextFunction } from 'express';
import { antiCheatService } from '../services/anticheat.service';
import { success } from '../../../shared/utils/response';
import {
  handleFlagSchema,
  mergeResumeSchema,
  resolveMergeSchema,
  findDuplicatesSchema,
} from '../dto/anticheat.dto';

export class AntiCheatController {
  async runChecks(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await antiCheatService.runAllChecks(req.params.referralId);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async findDuplicates(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = findDuplicatesSchema.parse(req.query);
      const result = await antiCheatService.findDuplicates(validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async listFlags(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await antiCheatService.listFlags();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async handleFlag(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = handleFlagSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await antiCheatService.handleFlag(req.params.recordId, {
        ...validated,
        handledBy: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async mergeResumes(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = mergeResumeSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await antiCheatService.mergeResumes({
        ...validated,
        mergedBy: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async resolveMerge(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = resolveMergeSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await antiCheatService.resolveMerge(req.params.recordId, {
        ...validated,
        handledBy: currentUserId,
      });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const antiCheatController = new AntiCheatController();

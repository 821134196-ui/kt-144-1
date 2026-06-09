import { Request, Response, NextFunction } from 'express';
import { positionService } from '../services/position.service';
import { success, successWithPagination } from '../../../shared/utils/response';
import { createPositionSchema, updatePositionSchema, listPositionSchema } from '../dto/position.dto';

export class PositionController {
  async createPosition(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createPositionSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'system';
      const result = await positionService.createPosition({ ...validated, publishedBy: currentUserId });
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async getPosition(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await positionService.getPosition(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async listPositions(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = listPositionSchema.parse(req.query);
      const { positions, total, page, pageSize } = await positionService.listPositions(validated);
      successWithPagination(res, positions, { total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }

  async updatePosition(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = updatePositionSchema.parse(req.body);
      const result = await positionService.updatePosition(req.params.id, validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async deletePosition(req: Request, res: Response, next: NextFunction) {
    try {
      await positionService.deletePosition(req.params.id);
      success(res, null, 204);
    } catch (err) {
      next(err);
    }
  }
}

export const positionController = new PositionController();

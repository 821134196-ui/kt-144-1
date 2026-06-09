import { Request, Response, NextFunction } from 'express';
import { integrationService } from '../services/integration.service';
import { success } from '../../../shared/utils/response';
import {
  createWebhookEndpointSchema,
  updateWebhookEndpointSchema,
  atsSyncPositionSchema,
  atsSyncCandidateSchema,
} from '../dto/integration.dto';

export class IntegrationController {
  async createWebhookEndpoint(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createWebhookEndpointSchema.parse(req.body);
      const result = await integrationService.createWebhookEndpoint(validated);
      success(res, result, 201);
    } catch (err) {
      next(err);
    }
  }

  async listWebhookEndpoints(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await integrationService.listWebhookEndpoints();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async getWebhookEndpoint(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await integrationService.getWebhookEndpoint(req.params.id);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async updateWebhookEndpoint(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = updateWebhookEndpointSchema.parse(req.body);
      const result = await integrationService.updateWebhookEndpoint(req.params.id, validated);
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async deleteWebhookEndpoint(req: Request, res: Response, next: NextFunction) {
    try {
      await integrationService.deleteWebhookEndpoint(req.params.id);
      success(res, null, 204);
    } catch (err) {
      next(err);
    }
  }

  async retryDeliveries(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await integrationService.retryFailedDeliveries();
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async syncAtsPosition(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = atsSyncPositionSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'ats-system';
      const result = await integrationService.syncAtsPosition({ ...validated, syncedBy: currentUserId });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }

  async syncAtsCandidate(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = atsSyncCandidateSchema.parse(req.body);
      const currentUserId = (req as unknown as { userId: string }).userId || 'ats-system';
      const result = await integrationService.syncAtsCandidate({ ...validated, syncedBy: currentUserId });
      success(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const integrationController = new IntegrationController();

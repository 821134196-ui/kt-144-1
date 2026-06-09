import { Router } from 'express';
import { integrationController } from '../controllers/integration.controller';

const router = Router();

router.post('/webhooks', integrationController.createWebhookEndpoint);
router.get('/webhooks', integrationController.listWebhookEndpoints);
router.get('/webhooks/:id', integrationController.getWebhookEndpoint);
router.put('/webhooks/:id', integrationController.updateWebhookEndpoint);
router.delete('/webhooks/:id', integrationController.deleteWebhookEndpoint);
router.post('/webhooks/retry', integrationController.retryDeliveries);

router.post('/ats/positions', integrationController.syncAtsPosition);
router.post('/ats/candidates', integrationController.syncAtsCandidate);

export { router as integrationRouter };

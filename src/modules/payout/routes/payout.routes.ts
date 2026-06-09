import { Router } from 'express';
import { payoutController } from '../controllers/payout.controller';

const router = Router();

router.get('/rewards', payoutController.listRewards);
router.get('/rewards/summary', payoutController.getPayoutSummary);
router.get('/rewards/:id', payoutController.getReward);
router.post('/rewards/:id/cancel', payoutController.cancelReward);

router.post('/batches', payoutController.createPayoutBatch);
router.get('/batches', payoutController.listPayoutBatches);
router.get('/batches/:id', payoutController.getPayoutBatch);
router.post('/batches/:id/confirm', payoutController.confirmPayout);

router.post('/appeals', payoutController.createAppeal);
router.post('/appeals/:id/handle', payoutController.handleAppeal);

export { router as payoutRouter };

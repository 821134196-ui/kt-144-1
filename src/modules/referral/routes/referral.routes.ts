import { Router } from 'express';
import { referralController } from '../controllers/referral.controller';

const router = Router();

router.post('/', referralController.submitReferral);
router.get('/', referralController.listReferrals);
router.get('/:id', referralController.getReferral);
router.patch('/:id/stage', referralController.updateStage);
router.patch('/:id/assign-hr', referralController.assignHr);

export { router as referralRouter };

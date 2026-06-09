import { Router } from 'express';
import { positionRouter } from '../../modules/position/routes/position.routes';
import { referralRouter } from '../../modules/referral/routes/referral.routes';
import { rewardRuleRouter } from '../../modules/reward/routes/reward-rule.routes';
import { antiCheatRouter } from '../../modules/anticheat/routes/anticheat.routes';
import { payoutRouter } from '../../modules/payout/routes/payout.routes';
import { analyticsRouter } from '../../modules/analytics/routes/analytics.routes';
import { integrationRouter } from '../../modules/integration/routes/integration.routes';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'referral-reward-backend',
      version: '1.0.0',
    },
  });
});

router.use('/positions', positionRouter);
router.use('/referrals', referralRouter);
router.use('/reward-rules', rewardRuleRouter);
router.use('/anticheat', antiCheatRouter);
router.use('/payout', payoutRouter);
router.use('/analytics', analyticsRouter);
router.use('/integration', integrationRouter);

export { router as appRouter };

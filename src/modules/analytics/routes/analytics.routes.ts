import { Router } from 'express';
import { analyticsController } from '../controllers/analytics.controller';

const router = Router();

router.get('/overview', analyticsController.getOverview);
router.get('/conversion-funnel', analyticsController.getConversionFunnel);
router.get('/department-ranking', analyticsController.getDepartmentRanking);
router.get('/position-ranking', analyticsController.getPositionRanking);
router.get('/cost-analysis', analyticsController.getCostAnalysis);

export { router as analyticsRouter };

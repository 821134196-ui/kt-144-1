import { Router } from 'express';
import { rewardRuleController } from '../controllers/reward-rule.controller';

const router = Router();

router.post('/', rewardRuleController.createRule);
router.get('/', rewardRuleController.listRules);
router.get('/default', rewardRuleController.getDefaultRule);
router.get('/:id', rewardRuleController.getRule);
router.put('/:id', rewardRuleController.updateRule);
router.delete('/:id', rewardRuleController.deleteRule);
router.get('/preview/:positionId', rewardRuleController.calculateStageRewards);

export { router as rewardRuleRouter };

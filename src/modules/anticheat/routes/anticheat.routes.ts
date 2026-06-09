import { Router } from 'express';
import { antiCheatController } from '../controllers/anticheat.controller';

const router = Router();

router.post('/check/:referralId', antiCheatController.runChecks);
router.get('/duplicates', antiCheatController.findDuplicates);
router.get('/flags', antiCheatController.listFlags);
router.post('/flags/:recordId/handle', antiCheatController.handleFlag);
router.post('/merge', antiCheatController.mergeResumes);
router.post('/merge/:recordId/resolve', antiCheatController.resolveMerge);

export { router as antiCheatRouter };

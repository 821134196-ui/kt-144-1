import { Router } from 'express';
import { positionController } from '../controllers/position.controller';

const router = Router();

router.post('/', positionController.createPosition);
router.get('/', positionController.listPositions);
router.get('/:id', positionController.getPosition);
router.put('/:id', positionController.updatePosition);
router.delete('/:id', positionController.deletePosition);

export { router as positionRouter };

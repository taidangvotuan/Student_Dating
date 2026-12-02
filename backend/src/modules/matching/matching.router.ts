import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import * as MatchingController from './matching.controller.js';

const router = Router();

router.use(authenticate);
router.delete('/:targetId', MatchingController.cancelMatch);

export default router;

import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { RATE_LIMITS, rateLimit } from '../../shared/middleware/rate-limit.js';
import * as MatchingController from './matching.controller.js';

const router = Router();

router.use(authenticate);
// M2 / SEQ-23: chỉ thành viên của match được hủy (kiểm trong repository).
router.post('/:matchId/unmatch', rateLimit(RATE_LIMITS.unmatch), MatchingController.unmatch);

export default router;

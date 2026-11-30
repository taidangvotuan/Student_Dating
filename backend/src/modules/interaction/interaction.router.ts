import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { RATE_LIMITS, rateLimit } from '../../shared/middleware/rate-limit.js';
import { requireVerifiedStudent } from '../../shared/middleware/require-verified-student.js';
import * as InteractionController from './interaction.controller.js';

const router = Router();

router.use(authenticate);
// C2 / Constraint-02 / SEQ-20: chỉ sinh viên đã xác thực mới được thích hoặc bỏ qua.
// m6: giới hạn tần suất thích/bỏ qua theo người dùng.
const interactionLimit = rateLimit(RATE_LIMITS.interaction);
router.post('/:targetId/like', requireVerifiedStudent, interactionLimit, InteractionController.like);
router.post('/:targetId/skip', requireVerifiedStudent, interactionLimit, InteractionController.skip);
// SEQ-24: chặn là thao tác an toàn, mọi tài khoản HOAT_DONG đều dùng được, không giới hạn.
router.post('/:targetId/block', InteractionController.block);

export default router;

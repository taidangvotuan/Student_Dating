import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireVerifiedStudent } from '../../shared/middleware/require-verified-student.js';
import * as InteractionController from './interaction.controller.js';

const router = Router();

router.use(authenticate);
// C2 / Constraint-02 / SEQ-20: chỉ sinh viên đã xác thực mới được thích hoặc bỏ qua.
router.post('/:targetId/like', requireVerifiedStudent, InteractionController.like);
router.post('/:targetId/skip', requireVerifiedStudent, InteractionController.skip);
// SEQ-24: chặn là thao tác an toàn, mọi tài khoản HOAT_DONG đều dùng được.
router.post('/:targetId/block', InteractionController.block);

export default router;

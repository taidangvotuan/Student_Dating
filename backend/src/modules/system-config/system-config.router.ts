import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as SystemConfigController from './system-config.controller.js';

// M11 / SEQ-29 / C6: chỉ ADMIN xem và sửa cấu hình hệ thống. Mount tại /api/admin/config.
const router = Router();

router.use(authenticate, requireRole(UserRole.ADMIN));
router.get('/', SystemConfigController.listConfig);
router.put('/:key', SystemConfigController.updateConfig);

export default router;

import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as AdminController from './admin.controller.js';

// M10 / SEQ-28 / C6: quản trị người dùng và nhật ký chỉ dành cho ADMIN. Mount tại /api/admin.
const router = Router();

router.use(authenticate, requireRole(UserRole.ADMIN));
router.get('/users', AdminController.listUsers);
router.get('/users/:userId', AdminController.getUser);
router.patch('/users/:userId/status', AdminController.updateUserStatus);
router.get('/audit-logs', AdminController.listAuditLogs);

export default router;

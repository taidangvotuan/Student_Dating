import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as UserController from './user.controller.js';

const router = Router();

router.use(authenticate);
router.get('/verification', UserController.getVerification);
router.post('/verification', UserController.submitVerification);
// C6 / Constraint-08 / SEQ-13: chỉ MODERATOR xem ảnh thẻ SV và duyệt/từ chối.
router.get(
  '/verification/pending',
  requireRole(UserRole.MODERATOR),
  UserController.listPendingVerifications
);
router.get(
  '/:userId/verification',
  requireRole(UserRole.MODERATOR),
  UserController.getVerificationForUser
);
// C4 / SEQ-28: chỉ ADMIN phân quyền.
router.put('/:userId/role', requireRole(UserRole.ADMIN), UserController.assignRole);
router.put(
  '/:userId/verification/approve',
  requireRole(UserRole.MODERATOR),
  UserController.approveVerification
);
router.put(
  '/:userId/verification/reject',
  requireRole(UserRole.MODERATOR),
  UserController.rejectVerification
);

export default router;

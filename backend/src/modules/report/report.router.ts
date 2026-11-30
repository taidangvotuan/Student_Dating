import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as ReportController from './report.controller.js';

const router = Router();

router.use(authenticate);
router.post('/', ReportController.createReport);
// C6 / Constraint-08 / SEQ-26: chỉ MODERATOR xem bằng chứng và xử lý báo cáo; ADMIN chỉ
// nhận số liệu tổng hợp (Dashboard).
router.get('/', requireRole(UserRole.MODERATOR), ReportController.listReports);
router.get('/:reportId', requireRole(UserRole.MODERATOR), ReportController.getReport);
router.patch(
  '/:reportId/status',
  requireRole(UserRole.MODERATOR),
  ReportController.reviewReport
);

export default router;

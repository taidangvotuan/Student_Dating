import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { RATE_LIMITS, rateLimit } from '../../shared/middleware/rate-limit.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as ReportController from './report.controller.js';

const router = Router();

router.use(authenticate);
// SEQ-25 / m6: giới hạn số báo cáo mỗi giờ để chống spam báo cáo.
router.post('/', rateLimit(RATE_LIMITS.reportCreate), ReportController.createReport);
// C6 / Constraint-08 / SEQ-26: chỉ MODERATOR xem bằng chứng và xử lý báo cáo; ADMIN chỉ
// nhận số liệu tổng hợp (Dashboard).
router.get('/', requireRole(UserRole.MODERATOR), ReportController.listReports);
router.get('/:reportId', requireRole(UserRole.MODERATOR), ReportController.getReport);
// M7: kiểm duyệt viên tự nhận báo cáo.
router.post('/:reportId/claim', requireRole(UserRole.MODERATOR), ReportController.claimReport);
router.patch(
  '/:reportId/status',
  requireRole(UserRole.MODERATOR),
  ReportController.reviewReport
);

export default router;

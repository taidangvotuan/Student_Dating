import { UserRole } from '@prisma/client';
import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { limitReportSubmission } from '../../shared/middleware/rate-limit.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as ReportController from './report.controller.js';

export function createReportRouter(auth: RequestHandler = authenticate) {
  const router = Router();
  const reviewer = requireRole(UserRole.MODERATOR, UserRole.ADMIN);
  router.use(auth);
  router.post('/', limitReportSubmission, ReportController.createReport);
  router.get('/', reviewer, ReportController.listReports);
  router.get('/:reportId', reviewer, ReportController.getReport);
  router.post('/:reportId/claim', reviewer, ReportController.claimReport);
  router.patch('/:reportId/status', reviewer, ReportController.reviewReport);
  return router;
}

export default createReportRouter();

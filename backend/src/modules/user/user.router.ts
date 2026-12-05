import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/prisma.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import { adminRepository } from '../admin/admin.repository.js';
import { RoleSchema } from '../admin/admin.schemas.js';
import { UserIdParamsSchema } from './user.schemas.js';

const router = Router();
const RestoreAccountSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
}).strict();

router.use(authenticate);
router.get(['/me', '/verification'], (req, res) => {
  res.json({
    status: 'success',
    data: { id: req.user!.id, role: req.userRole ?? UserRole.USER, emailVerified: true },
  });
});
router.get('/pilot/operations', requireRole(UserRole.MODERATOR, UserRole.ADMIN), async (_req, res, next) => {
  try {
    const [counts] = await prisma.$queryRaw<Array<{
      pendingMatches: number;
      retryingMatches: number;
      overdueReports: number;
    }>>`
      SELECT
        (SELECT count(*)::int FROM student_private.match_work) AS "pendingMatches",
        (SELECT count(*)::int FROM student_private.match_work WHERE attempts > 0) AS "retryingMatches",
        (
          SELECT count(*)::int
          FROM public.reports AS report
          WHERE report.created_at < now() - interval '24 hours'
            AND NOT EXISTS (
              SELECT 1 FROM public.report_histories AS history WHERE history.report_id = report.id
            )
        ) AS "overdueReports"
    `;
    res.json({ status: 'success', data: counts });
  } catch (error) {
    next(error);
  }
});
router.put('/:userId/role', requireRole(UserRole.ADMIN), async (req, res, next) => {
  try {
    const { userId } = UserIdParamsSchema.parse(req.params);
    const data = await adminRepository.assignRole(req.user!.id, userId, RoleSchema.parse(req.body));
    res.json({ status: 'success', data });
  } catch (error) { next(error); }
});
router.post('/:userId/restore-account', requireRole(UserRole.ADMIN), async (req, res, next) => {
  try {
    const { userId } = UserIdParamsSchema.parse(req.params);
    const { reason } = RestoreAccountSchema.parse(req.body);
    const data = await adminRepository.restore(req.user!.id, userId, reason);
    res.json({ status: 'success', data });
  } catch (error) {
    next(error);
  }
});

export default router;

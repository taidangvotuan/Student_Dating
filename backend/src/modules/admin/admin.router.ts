import { UserRole } from '@prisma/client';
import { Router, type Request, type RequestHandler } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import { adminRepository } from './admin.repository.js';
import { moderationRepository } from './admin.moderation.js';
import { getAnalytics } from './admin.analytics.js';
import { analyticsCsv } from './admin.csv.js';
import {
  AssignmentSchema,
  AnalyticsQuerySchema,
  GroupPatchSchema,
  GroupSchema,
  IdSchema,
  IdentityReviewSchema,
  InterestPatchSchema,
  InterestSchema,
  PageSchema,
  ReasonSchema,
  RevisionQuerySchema,
  RevisionReviewSchema,
  RoleSchema,
  RosterImportSchema,
  SemesterSchema,
  SettingsSchema,
} from './admin.schemas.js';

const respond =
  (action: (req: Request) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      res.status(status).json({ status: 'success', data: await action(req) });
    } catch (error) {
      next(error);
    }
  };
const id = (req: Request) => IdSchema.parse(req.params).id;
const router = Router();
router.use(authenticate, requireRole(UserRole.ADMIN));
router.post(
  '/reports/:id/assign',
  respond((req) => {
    const body = AssignmentSchema.parse(req.body);
    return adminRepository.assignCase(
      req.user!.id,
      'report',
      id(req),
      body.reviewerId,
      body.reason
    );
  })
);
router.post(
  '/profiles/:id/assign',
  respond((req) => {
    const body = AssignmentSchema.parse(req.body);
    return adminRepository.assignCase(
      req.user!.id,
      'profile',
      id(req),
      body.reviewerId,
      body.reason
    );
  })
);
router.get(
  '/accounts',
  respond((req) => adminRepository.accounts(PageSchema.parse(req.query)))
);
router.put(
  '/accounts/:id/role',
  respond((req) => adminRepository.assignRole(req.user!.id, id(req), RoleSchema.parse(req.body)))
);
router.post(
  '/accounts/:id/restore-profile',
  respond((req) =>
    adminRepository.restoreProfile(req.user!.id, id(req), ReasonSchema.parse(req.body).reason)
  )
);
router.post(
  '/accounts/:id/restore',
  respond((req) =>
    adminRepository.restore(req.user!.id, id(req), ReasonSchema.parse(req.body).reason)
  )
);
router.get(
  '/roster',
  respond((req) => adminRepository.roster(PageSchema.parse(req.query)))
);
router.post(
  '/roster/import',
  respond((req) => {
    const body = RosterImportSchema.parse(req.body);
    return adminRepository.importRoster(req.user!.id, body.csv, body.dryRun);
  })
);
router.get(
  '/interests',
  respond(() => adminRepository.interests())
);
router.post(
  '/interests',
  respond(
    (req) => adminRepository.saveInterest(req.user!.id, null, InterestSchema.parse(req.body)),
    201
  )
);
router.patch(
  '/interests/:id',
  respond((req) =>
    adminRepository.saveInterest(req.user!.id, id(req), InterestPatchSchema.parse(req.body))
  )
);
router.post(
  '/interest-groups',
  respond((req) => adminRepository.saveGroup(req.user!.id, null, GroupSchema.parse(req.body)), 201)
);
router.patch(
  '/interest-groups/:id',
  respond((req) =>
    adminRepository.saveGroup(req.user!.id, id(req), GroupPatchSchema.parse(req.body))
  )
);
router.get(
  '/settings',
  respond(() => adminRepository.settings())
);
router.put(
  '/settings',
  respond((req) => adminRepository.updateSettings(req.user!.id, SettingsSchema.parse(req.body)))
);
router.get(
  '/semesters',
  respond(() => adminRepository.semesters())
);
router.post(
  '/semesters',
  respond(
    (req) => adminRepository.createSemester(req.user!.id, SemesterSchema.parse(req.body)),
    201
  )
);
router.get(
  '/identity-requests',
  respond((req) => adminRepository.identityRequests(PageSchema.parse(req.query)))
);
router.post(
  '/identity-requests/:id/review',
  respond((req) =>
    adminRepository.reviewIdentity(req.user!.id, id(req), IdentityReviewSchema.parse(req.body))
  )
);
router.get(
  '/analytics',
  respond((req) => getAnalytics(AnalyticsQuerySchema.parse(req.query)))
);
router.get('/analytics/export', async (req, res, next) => {
  try {
    const result = await getAnalytics(AnalyticsQuerySchema.parse(req.query));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="student-dating-analytics.csv"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(analyticsCsv(result.reports));
  } catch (error) {
    next(error);
  }
});

export const moderationRouter = Router();
moderationRouter.use(authenticate, requireRole(UserRole.MODERATOR, UserRole.ADMIN));
moderationRouter.get(
  '/profiles',
  respond((req) =>
    moderationRepository.profiles(req.user!.id, RevisionQuerySchema.parse(req.query))
  )
);
moderationRouter.get(
  '/profiles/:id',
  respond((req) => moderationRepository.profile(req.user!.id, id(req)))
);
moderationRouter.post(
  '/profiles/:id/claim',
  respond((req) => moderationRepository.claim(req.user!.id, id(req)))
);
moderationRouter.post(
  '/profiles/:id/review',
  respond((req) =>
    moderationRepository.review(req.user!.id, id(req), RevisionReviewSchema.parse(req.body))
  )
);
export default router;

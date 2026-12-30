import { UserRole } from '@prisma/client';
import { Router, type Request, type RequestHandler } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import { adminService } from './admin.service.js';
import {
  AccountLookupSchema,
  AccountsQuerySchema,
  AssignmentSchema,
  AnalyticsQuerySchema,
  GroupPatchSchema,
  GroupSchema,
  IdSchema,
  InterestPatchSchema,
  InterestSchema,
  ReasonSchema,
  RestoreImageSchema,
  RevisionQuerySchema,
  RevisionReviewSchema,
  RoleSchema,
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
export function createAdminRouter(service = adminService, auth: RequestHandler = authenticate) {
  const router = Router();
  router.use(auth, requireRole(UserRole.ADMIN));
  router.post(
    '/reports/:id/assign',
    respond((req) => {
      const body = AssignmentSchema.parse(req.body);
      return service.assignCase(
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
      return service.assignCase(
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
    respond((req) => service.accounts(AccountsQuerySchema.parse(req.query)))
  );
  router.post(
    '/accounts/lookup',
    respond((req) => service.lookupAccount(req.user!.id, AccountLookupSchema.parse(req.body)))
  );
  router.put(
    '/accounts/:id/role',
    respond((req) => service.assignRole(req.user!.id, id(req), RoleSchema.parse(req.body)))
  );
  router.post(
    '/accounts/:id/restore-profile',
    respond((req) =>
      service.restoreProfile(req.user!.id, id(req), ReasonSchema.parse(req.body).reason)
    )
  );
  router.post(
    '/accounts/:id/restore-image',
    respond((req) =>
      service.restoreImage(req.user!.id, id(req), RestoreImageSchema.parse(req.body))
    )
  );
  router.post(
    '/accounts/:id/restore',
    respond((req) =>
      service.restore(req.user!.id, id(req), ReasonSchema.parse(req.body).reason)
    )
  );
  router.get(
    '/interests',
    respond(() => service.interests())
  );
  router.post(
    '/interests',
    respond(
      (req) => service.saveInterest(req.user!.id, null, InterestSchema.parse(req.body)),
      201
    )
  );
  router.patch(
    '/interests/:id',
    respond((req) =>
      service.saveInterest(req.user!.id, id(req), InterestPatchSchema.parse(req.body))
    )
  );
  router.post(
    '/interest-groups',
    respond((req) => service.saveGroup(req.user!.id, null, GroupSchema.parse(req.body)), 201)
  );
  router.patch(
    '/interest-groups/:id',
    respond((req) =>
      service.saveGroup(req.user!.id, id(req), GroupPatchSchema.parse(req.body))
    )
  );
  router.get(
    '/settings',
    respond(() => service.settings())
  );
  router.put(
    '/settings',
    respond((req) => service.updateSettings(req.user!.id, SettingsSchema.parse(req.body)))
  );
  router.get(
    '/semesters',
    respond(() => service.semesters())
  );
  router.post(
    '/semesters',
    respond(
      (req) => service.createSemester(req.user!.id, SemesterSchema.parse(req.body)),
      201
    )
  );
  router.get(
    '/analytics',
    respond((req) => service.analytics(AnalyticsQuerySchema.parse(req.query)))
  );
  router.get('/analytics/export', async (req, res, next) => {
    try {
      const csv = await service.exportAnalytics(AnalyticsQuerySchema.parse(req.query));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="student-dating-analytics.csv"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });
  return router;
}

export function createModerationRouter(service = adminService) {
  const moderationRouter = Router();
  moderationRouter.use(authenticate, requireRole(UserRole.MODERATOR, UserRole.ADMIN));
  moderationRouter.get(
    '/profiles',
    respond((req) =>
      service.profiles(req.user!.id, RevisionQuerySchema.parse(req.query))
    )
  );
  moderationRouter.get(
    '/profiles/:id',
    respond((req) => service.profile(req.user!.id, id(req)))
  );
  moderationRouter.post(
    '/profiles/:id/claim',
    respond((req) => service.claim(req.user!.id, id(req)))
  );
  moderationRouter.post(
    '/profiles/:id/review',
    respond((req) =>
      service.review(req.user!.id, id(req), RevisionReviewSchema.parse(req.body))
    )
  );
  return moderationRouter;
}

export const moderationRouter = createModerationRouter();
export default createAdminRouter();

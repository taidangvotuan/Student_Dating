import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { userService } from './user.service.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import { ReasonSchema, RoleSchema } from '../admin/admin.schemas.js';
import { UserIdParamsSchema } from './user.schemas.js';

export function createUserRouter(service = userService) {
  const router = Router();
  router.use(authenticate);
  router.get(['/me', '/verification'], (req, res) => {
    res.json({
      status: 'success',
      data: service.me(req.user!.id, req.userRole),
    });
  });
  router.get('/pilot/operations', requireRole(UserRole.MODERATOR, UserRole.ADMIN), async (_req, res, next) => {
    try {
      const counts = await service.operations();
      res.json({ status: 'success', data: counts });
    } catch (error) {
      next(error);
    }
  });
  router.put('/:userId/role', requireRole(UserRole.ADMIN), async (req, res, next) => {
    try {
      const { userId } = UserIdParamsSchema.parse(req.params);
      const data = await service.assignRole(req.user!.id, userId, RoleSchema.parse(req.body));
      res.json({ status: 'success', data });
    } catch (error) { next(error); }
  });
  router.post('/:userId/restore-account', requireRole(UserRole.ADMIN), async (req, res, next) => {
    try {
      const { userId } = UserIdParamsSchema.parse(req.params);
      const { reason } = ReasonSchema.parse(req.body);
      const data = await service.restore(req.user!.id, userId, reason);
      res.json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  });
  return router;
}

export default createUserRouter();

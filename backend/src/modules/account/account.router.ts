import { UserRole } from '@prisma/client';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../../supabase/supabase.js';
import { authenticate, authenticateIdentity } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import { AppError } from '../../shared/errors/AppError.js';
import { accountService } from './account.service.js';
import {
  accountSupport,
  AccountRequestSchema,
  AccountResponseSchema,
} from './account.support.js';
import { assertRecentPasswordSignIn } from './account.reauthentication.js';
const router = Router();
const EmptyBody = z.object({}).strict();
const respond =
  (action: (req: Request) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.status(status).json({ status: 'success', data: await action(req) });
    } catch (error) {
      next(error);
    }
  };

// Students can read the rules before consenting and creating an account.
router.get('/community-rules', respond(() => accountSupport.rules()));
router.get(
  '/requests/queue',
  authenticate,
  requireRole(UserRole.ADMIN),
  respond((req) => accountSupport.queue(
    req.user!.id,
    z.coerce.number().int().min(0).max(100000).default(0).parse(req.query.offset)
  ))
);
router.post(
  '/requests/:id/respond',
  authenticate,
  requireRole(UserRole.ADMIN),
  respond((req) => accountSupport.respond(
    req.user!.id,
    z.string().uuid().parse(req.params.id),
    AccountResponseSchema.parse(req.body).response
  ))
);

router.use(authenticateIdentity);
router.get('/status', respond((req) => accountService.status(req.user!.id)));
router.get('/requests', respond((req) => accountSupport.mine(req.user!.id)));
router.post('/requests', respond(
  (req) => accountSupport.submit(req.user!.id, AccountRequestSchema.parse(req.body)),
  201
));
router.post('/deactivate', async (req, res, next) => {
  try {
    EmptyBody.parse(req.body ?? {});
    res.json({
      status: 'success',
      data: await accountService.deactivate(req.user!.id),
    });
  } catch (error) {
    next(error);
  }
});
router.post('/reactivate', async (req, res, next) => {
  try {
    EmptyBody.parse(req.body ?? {});
    const token = req.headers.authorization!.slice(7).trim();
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    const signedIn = Date.parse(data.user?.last_sign_in_at ?? '');
    if (
      error ||
      !data.user?.email_confirmed_at ||
      data.user.id !== req.user!.id ||
      !Number.isFinite(signedIn) ||
      Date.now() - signedIn > 5 * 60_000 ||
      signedIn > Date.now() + 60_000
    )
      throw new AppError(
        401,
        'Sign in again before reactivating your account.',
        'REAUTH_REQUIRED'
      );
    assertRecentPasswordSignIn(token);
    res.json({
      status: 'success',
      data: await accountService.reactivate(req.user!.id),
    });
  } catch (error) {
    next(error);
  }
});
export default router;

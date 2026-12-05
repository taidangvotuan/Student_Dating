import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../../supabase/supabase.js';
import { authenticateIdentity } from '../../shared/middleware/authenticate.js';
import { AppError } from '../../shared/errors/AppError.js';
import { accountService } from './account.service.js';
import { EnrollSchema, IdentityRequestSchema } from './account.schemas.js';
import { assertRecentPasswordSignIn } from './account.reauthentication.js';
const router = Router();
const EmptyBody = z.object({}).strict();
router.use(authenticateIdentity);
router.get('/status', async (req, res, next) => {
  try {
    res.json({
      status: 'success',
      data: await accountService.status(req.user!.id),
    });
  } catch (error) {
    next(error);
  }
});
router.post('/enroll', async (req, res, next) => {
  try {
    const { studentNumber } = EnrollSchema.parse(req.body);
    res.json({
      status: 'success',
      data: await accountService.enroll(req.user!.id, studentNumber),
    });
  } catch (error) {
    next(error);
  }
});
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
router.post('/identity-requests', async (req, res, next) => {
  try {
    res
      .status(201)
      .json({
        status: 'success',
        data: await accountService.requestIdentity(
          req.user!.id,
          IdentityRequestSchema.parse(req.body)
        ),
      });
  } catch (error) {
    next(error);
  }
});
export default router;

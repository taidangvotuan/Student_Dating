import type { Request, Response, NextFunction } from 'express';
import type { User } from '@supabase/supabase-js';
import { UserRole } from '@prisma/client';
import { supabaseAdmin } from '../../supabase/supabase.js';
import { z } from 'zod';
import { resolvePilotAccount } from './pilot-account.js';
import { limitAccount } from './rate-limit.js';
import { AppError } from '../errors/AppError.js';

declare global {
  namespace Express {
    interface Request {
      user?: Pick<User, 'id'>;
      userRole?: UserRole;
    }
  }
}

export function getUserRoleFromClaims(appMetadata: unknown): UserRole | undefined {
  if (typeof appMetadata !== 'object' || appMetadata === null || !('user_role' in appMetadata)) {
    return undefined;
  }

  const role = appMetadata.user_role;
  return role === UserRole.USER || role === UserRole.MODERATOR || role === UserRole.ADMIN
    ? role
    : undefined;
}

async function verifySupabaseIdentity(token: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.getClaims(token);
  if (error) return null;
  const studentId = z.string().uuid().safeParse(data?.claims?.sub);
  return studentId.success ? studentId.data : null;
}

async function verifyRequest(req: Request, res: Response, verifyIdentity: typeof verifySupabaseIdentity) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new AppError(401, 'Missing or invalid Authorization header.');
  }
  const token = header.slice(7).trim();
  if (!token) throw new AppError(401, 'Bearer token cannot be empty.');
  let studentId: string | null;
  try {
    studentId = await verifyIdentity(token);
  } catch {
    studentId = null;
  }
  if (!studentId) throw new AppError(401, 'Invalid or expired token.');
  await limitAccount(studentId, res);
  return studentId;
}

export function createAuthenticate(
  verifyIdentity = verifySupabaseIdentity,
  getAccount = resolvePilotAccount
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const studentId = await verifyRequest(req, res, verifyIdentity);
      const account = await getAccount(studentId);
      if (!account) return next(new AppError(403, 'Account is not eligible for the UIT pilot.'));
      req.user = { id: studentId };
      req.userRole = account.role;
    } catch (error) {
      next(error);
      return;
    }
    next();
  };
}

export const authenticate = createAuthenticate();

/** Verifies only the Auth identity; enrollment/lifecycle endpoints apply their own state guards. */
export function createIdentityAuthenticate(verifyIdentity = verifySupabaseIdentity) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.user = { id: await verifyRequest(req, res, verifyIdentity) };
    } catch (error) {
      return next(error);
    }
    next();
  };
}
export const authenticateIdentity = createIdentityAuthenticate();

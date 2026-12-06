import type { Request, Response, NextFunction } from 'express';
import type { User } from '@supabase/supabase-js';
import { UserRole } from '@prisma/client';
import { supabaseAdmin } from '../../supabase/supabase.js';
import { z } from 'zod';
import { resolvePilotAccount } from './pilot-account.js';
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

export function createAuthenticate(
  verifyIdentity = verifySupabaseIdentity,
  getAccount = resolvePilotAccount
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError(401, 'Missing or invalid Authorization header.'));
    }

    const token = header.slice(7).trim();
    if (!token) return next(new AppError(401, 'Bearer token cannot be empty.'));

    let studentId: string | null;
    try {
      studentId = await verifyIdentity(token);
    } catch {
      studentId = null;
    }
    if (!studentId) return next(new AppError(401, 'Invalid or expired token.'));

    try {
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
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ') || !header.slice(7).trim()) return next(new AppError(401, 'Missing or invalid Authorization header.'));
    try {
      const id = await verifyIdentity(header.slice(7).trim());
      if (!id) return next(new AppError(401, 'Invalid or expired token.'));
      req.user = { id };
      next();
    } catch { next(new AppError(401, 'Invalid or expired token.')); }
  };
}
export const authenticateIdentity = createIdentityAuthenticate();

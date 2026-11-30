import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { User } from '@supabase/supabase-js';
import type { UserRole } from '@prisma/client';
import { AppError } from '../errors/AppError.js';
import {
  verifySupabaseAccessToken,
  type AccessTokenVerifier,
} from '../auth/access-token.js';
import type { AccountAccess } from '../auth/account-access.repository.js';
import {
  assertAccountUsable,
  getAccountAccess,
  type AccountAccessService,
} from '../auth/account-access.service.js';

declare global {
  namespace Express {
    interface Request {
      user?: Pick<User, 'id'>;
      /** m7: vai trò đọc từ user_roles, không lấy từ claim JWT. */
      userRole?: UserRole;
      /** C1, C2: trạng thái tài khoản và xác thực tại thời điểm request. */
      account?: AccountAccess;
    }
  }
}

export interface AuthenticateDependencies {
  readonly verifyToken: AccessTokenVerifier;
  readonly getAccountAccess: AccountAccessService['getAccountAccess'];
}

/**
 * SEQ-14, C1, m7: xác minh JWT Supabase, sau đó đọc account_status và vai trò từ CSDL.
 * Tài khoản không ở HOAT_DONG bị từ chối với 403 (ACCOUNT_LOCKED, EMAIL_NOT_VERIFIED...).
 */
export function createAuthenticate(dependencies: AuthenticateDependencies): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError(401, 'Missing or invalid Authorization header.', 'AUTH_TOKEN_MISSING'));
    }

    const token = header.slice(7).trim();
    if (!token) {
      return next(new AppError(401, 'Bearer token cannot be empty.', 'AUTH_TOKEN_MISSING'));
    }

    let userId: string | null;
    try {
      userId = await dependencies.verifyToken(token);
    } catch {
      return next(new AppError(401, 'Invalid or expired token.', 'AUTH_TOKEN_INVALID'));
    }
    if (!userId) {
      return next(new AppError(401, 'Invalid or expired token.', 'AUTH_TOKEN_INVALID'));
    }

    try {
      const access = await dependencies.getAccountAccess(userId);
      assertAccountUsable(access);
      req.user = { id: userId };
      req.userRole = access.role;
      req.account = access;
      next();
    } catch (error: unknown) {
      next(error);
    }
  };
}

export const authenticate = createAuthenticate({
  verifyToken: verifySupabaseAccessToken,
  getAccountAccess,
});

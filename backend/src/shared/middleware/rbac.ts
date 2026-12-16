import { UserRole } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication is required.'));
    }
    
    if (!req.userRole || !allowedRoles.includes(req.userRole)) {
      return next(new AppError(403, 'You do not have permission to access this resource.'));
    }

    next();
  };
}

/**
 * Dating features (discovery, likes, chat, profile editing, avatar upload) are
 * for students only. Moderators and admins oversee the pilot and must not
 * browse, like or message the students they moderate.
 */
export const requireStudent: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    return next(new AppError(401, 'Authentication is required.'));
  }
  if (req.userRole !== UserRole.USER) {
    return next(
      new AppError(
        403,
        'Staff accounts cannot use student dating features.',
        'STAFF_NOT_ALLOWED'
      )
    );
  }
  next();
};

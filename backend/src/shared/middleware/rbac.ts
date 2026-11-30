import { UserRole } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';

/**
 * C6 / Constraint-08: vai trò lấy từ req.userRole do authenticate đọc từ user_roles (m7).
 * MODERATOR: duyệt thẻ SV, xử lý báo cáo. ADMIN: người dùng, phân quyền, cấu hình, thống kê.
 */
export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED'));
    }

    if (!req.userRole || !allowedRoles.includes(req.userRole)) {
      return next(
        new AppError(403, 'You do not have permission to access this resource.', 'FORBIDDEN_ROLE')
      );
    }

    next();
  };
}

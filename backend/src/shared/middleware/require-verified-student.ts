import { VerificationStatus } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';

/**
 * C2 / Constraint-02 / SEQ-20, SEQ-21, SEQ-22: chỉ sinh viên đã xác nhận email (tài khoản
 * HOAT_DONG, kiểm ở authenticate) và có thẻ SV được duyệt (DA_XAC_THUC) mới được truy cập
 * Discovery, thích, bỏ qua và gửi tin nhắn. Phải đặt sau authenticate.
 */
export const requireVerifiedStudent: RequestHandler = (req, _res, next) => {
  if (!req.user || !req.account) {
    return next(new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED'));
  }
  if (req.account.verificationStatus !== VerificationStatus.DA_XAC_THUC) {
    return next(
      new AppError(
        403,
        'Student verification is required before using connection features.',
        'VERIFICATION_REQUIRED'
      )
    );
  }
  next();
};

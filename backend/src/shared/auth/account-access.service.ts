import { AccountStatus } from '@prisma/client';
import { AppError } from '../errors/AppError.js';
import { logger } from '../logger/logger.js';
import {
  noopAccountAccessCache,
  type AccountAccessCache,
} from './account-access.cache.js';
import {
  accountAccessRepository,
  type AccountAccess,
  type AccountAccessRepository,
} from './account-access.repository.js';

export const ACCOUNT_ACCESS_CACHE_TTL_SECONDS = 30;

export interface AccountAccessService {
  getAccountAccess(userId: string): Promise<AccountAccess | null>;
  invalidate(userId: string): Promise<void>;
}

export function createAccountAccessService(
  repository: AccountAccessRepository,
  getCache: () => AccountAccessCache,
  ttlSeconds: number = ACCOUNT_ACCESS_CACHE_TTL_SECONDS
): AccountAccessService {
  return {
    async getAccountAccess(userId) {
      try {
        const cached = await getCache().get(userId);
        if (cached) return cached;
      } catch (error) {
        // Redis lỗi không được chặn đăng nhập: đọc thẳng CSDL.
        logger.warn('[Account Access] Cache read failed', {
          action: 'auth.account_access.cache_read_failed',
          userId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      const access = await repository.findAccountAccess(userId);
      if (access) {
        try {
          await getCache().set(access, ttlSeconds);
        } catch (error) {
          logger.warn('[Account Access] Cache write failed', {
            action: 'auth.account_access.cache_write_failed',
            userId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return access;
    },

    async invalidate(userId) {
      try {
        await getCache().delete(userId);
      } catch (error) {
        // Cache cũ tự hết hạn sau ttlSeconds; ghi lỗi để vận hành theo dõi.
        logger.error('[Account Access] Cache invalidation failed', {
          action: 'auth.account_access.cache_invalidation_failed',
          userId,
          ttlSeconds,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}

/**
 * C1 / State-TaiKhoan: chỉ tài khoản HOAT_DONG được dùng API và Socket.IO.
 * Dùng chung cho middleware HTTP và middleware Socket.IO.
 */
export function assertAccountUsable(
  access: AccountAccess | null
): asserts access is AccountAccess {
  if (!access) {
    throw new AppError(403, 'Student account not found.', 'ACCOUNT_NOT_FOUND');
  }
  switch (access.accountStatus) {
    case AccountStatus.HOAT_DONG:
      return;
    case AccountStatus.CHO_XAC_THUC:
      throw new AppError(403, 'Please confirm your university email first.', 'EMAIL_NOT_VERIFIED');
    case AccountStatus.TAM_KHOA:
    case AccountStatus.KHOA_VINH_VIEN:
      throw new AppError(403, 'This account is locked.', 'ACCOUNT_LOCKED');
    case AccountStatus.NGUNG_SU_DUNG:
      throw new AppError(403, 'This account has been deactivated.', 'ACCOUNT_DEACTIVATED');
  }
}

let activeCache: AccountAccessCache = noopAccountAccessCache;

/** Gọi khi khởi động (src/index.ts) để dùng Redis làm cache. */
export function configureAccountAccessCache(cache: AccountAccessCache): void {
  activeCache = cache;
}

const accountAccessService = createAccountAccessService(
  accountAccessRepository,
  () => activeCache
);

export const getAccountAccess = accountAccessService.getAccountAccess;
export const invalidateAccountAccess = accountAccessService.invalidate;

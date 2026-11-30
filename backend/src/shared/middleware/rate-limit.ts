import type { RequestHandler } from 'express';
import type { RedisClientType } from 'redis';
import { AppError } from '../errors/AppError.js';
import { logger } from '../logger/logger.js';

/**
 * m6 / SEQ-20, SEQ-22, SEQ-25: giới hạn tần suất theo người dùng bằng Redis (cửa sổ cố định).
 * Không thêm thư viện: INCR + EXPIRE trên client Redis đã có.
 */
export interface RateLimitStore {
  /** Tăng bộ đếm và trả về số lần trong cửa sổ hiện tại cùng số giây còn lại. */
  increment(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
}

export interface RateLimitRule {
  readonly name: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

/** Giới hạn mặc định cho các thao tác dễ bị spam. */
export const RATE_LIMITS = {
  interaction: { name: 'interaction', limit: 200, windowSeconds: 3600 },
  unmatch: { name: 'unmatch', limit: 30, windowSeconds: 3600 },
  chatMessage: { name: 'chat-message', limit: 60, windowSeconds: 60 },
  reportCreate: { name: 'report-create', limit: 10, windowSeconds: 3600 },
  mediaUpload: { name: 'media-upload', limit: 30, windowSeconds: 3600 },
} as const satisfies Record<string, RateLimitRule>;

export function createRedisRateLimitStore(client: RedisClientType): RateLimitStore {
  return {
    async increment(key, windowSeconds) {
      const count = Number(await client.incr(key));
      if (count === 1) {
        await client.expire(key, windowSeconds);
      }
      let ttlSeconds = Number(await client.ttl(key));
      if (ttlSeconds < 0) {
        // Khóa mất TTL (vd. EXPIRE lỗi giữa chừng): đặt lại để không khóa vĩnh viễn.
        await client.expire(key, windowSeconds);
        ttlSeconds = windowSeconds;
      }
      return { count, ttlSeconds };
    },
  };
}

let activeStore: RateLimitStore | undefined;

/** Gọi khi khởi động (src/index.ts). Chưa cấu hình thì không giới hạn (dùng trong test). */
export function configureRateLimitStore(store: RateLimitStore | undefined): void {
  activeStore = store;
}

export function rateLimit(
  rule: RateLimitRule,
  getStore: () => RateLimitStore | undefined = () => activeStore
): RequestHandler {
  return async (req, res, next) => {
    const store = getStore();
    if (!store) return next();
    if (!req.user) {
      return next(new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED'));
    }

    let result: { count: number; ttlSeconds: number };
    try {
      result = await store.increment(
        `rate-limit:v1:${rule.name}:${req.user.id}`,
        rule.windowSeconds
      );
    } catch (error) {
      // Redis lỗi không được chặn nghiệp vụ chính; ghi cảnh báo để vận hành theo dõi.
      logger.warn('[Rate Limit] Store unavailable, request allowed', {
        action: 'rate_limit.store_failed',
        rule: rule.name,
        userId: req.user.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return next();
    }

    if (result.count > rule.limit) {
      res.setHeader('Retry-After', String(Math.max(result.ttlSeconds, 1)));
      logger.warn('[Rate Limit] Limit exceeded', {
        action: 'rate_limit.exceeded',
        rule: rule.name,
        userId: req.user.id,
        count: result.count,
      });
      return next(new AppError(429, 'Too many requests. Please try again later.', 'RATE_LIMITED'));
    }
    next();
  };
}

import {
  AccountStatus,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import type { RedisClientType } from 'redis';
import { z } from 'zod';
import type { AccountAccess } from './account-access.repository.js';

export interface AccountAccessCache {
  get(userId: string): Promise<AccountAccess | undefined>;
  set(access: AccountAccess, ttlSeconds: number): Promise<void>;
  delete(userId: string): Promise<void>;
}

const CachedAccountAccessSchema = z
  .object({
    userId: z.string().uuid(),
    accountStatus: z.enum(AccountStatus),
    role: z.enum(UserRole),
    verificationStatus: z.enum(VerificationStatus).nullable(),
  })
  .strict();

function cacheKey(userId: string): string {
  return `account-access:v1:${userId}`;
}

export const noopAccountAccessCache: AccountAccessCache = {
  async get() {
    return undefined;
  },
  async set() {},
  async delete() {},
};

export function createRedisAccountAccessCache(client: RedisClientType): AccountAccessCache {
  return {
    async get(userId) {
      const raw = await client.get(cacheKey(userId));
      if (raw === null) return undefined;

      let payload: unknown;
      try {
        payload = JSON.parse(String(raw));
      } catch {
        // Dữ liệu cache hỏng được coi như cache miss; lần đọc DB tiếp theo sẽ ghi đè.
        return undefined;
      }
      const parsed = CachedAccountAccessSchema.safeParse(payload);
      return parsed.success && parsed.data.userId === userId ? parsed.data : undefined;
    },

    async set(access, ttlSeconds) {
      await client.set(cacheKey(access.userId), JSON.stringify(access), {
        expiration: { type: 'EX', value: ttlSeconds },
      });
    },

    async delete(userId) {
      await client.del(cacheKey(userId));
    },
  };
}

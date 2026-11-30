import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AccountStatus, UserRole, VerificationStatus, type PrismaClient } from '@prisma/client';
import type { RedisClientType } from 'redis';
import {
  createAccountAccessRepository,
  type AccountAccess,
} from '../src/shared/auth/account-access.repository.js';
import {
  createRedisAccountAccessCache,
  type AccountAccessCache,
} from '../src/shared/auth/account-access.cache.js';
import { createAccountAccessService } from '../src/shared/auth/account-access.service.js';

const userId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const access: AccountAccess = {
  userId,
  accountStatus: AccountStatus.HOAT_DONG,
  role: UserRole.ADMIN,
  verificationStatus: VerificationStatus.DA_XAC_THUC,
};

function memoryCache(initial?: AccountAccess) {
  const calls: string[] = [];
  let stored = initial;
  const cache: AccountAccessCache = {
    async get(id) {
      calls.push(`get:${id}`);
      return stored;
    },
    async set(value, ttl) {
      calls.push(`set:${value.userId}:${ttl}`);
      stored = value;
    },
    async delete(id) {
      calls.push(`delete:${id}`);
      stored = undefined;
    },
  };
  return { cache, calls };
}

describe('AccountAccessRepository (C1, m7)', () => {
  it('reads status, role and verification in one query and defaults the role to USER', async () => {
    let query: unknown;
    const repository = createAccountAccessRepository({
      student: {
        findUnique: async (args: unknown) => {
          query = args;
          return {
            id: userId,
            accountStatus: AccountStatus.TAM_KHOA,
            userRole: null,
            verification: null,
          };
        },
      },
    } as unknown as PrismaClient);

    assert.deepEqual(await repository.findAccountAccess(userId), {
      userId,
      accountStatus: AccountStatus.TAM_KHOA,
      role: UserRole.USER,
      verificationStatus: null,
    });
    assert.deepEqual(query, {
      where: { id: userId },
      select: {
        id: true,
        accountStatus: true,
        userRole: { select: { role: true } },
        verification: { select: { status: true } },
      },
    });
  });
});

describe('AccountAccessService', () => {
  it('serves a cached entry without reading the database', async () => {
    const { cache } = memoryCache(access);
    const service = createAccountAccessService(
      { findAccountAccess: async () => { throw new Error('must not read DB'); } },
      () => cache
    );

    assert.deepEqual(await service.getAccountAccess(userId), access);
  });

  it('reads the database on a cache miss and stores the result with the TTL', async () => {
    const { cache, calls } = memoryCache();
    const service = createAccountAccessService(
      { findAccountAccess: async () => access },
      () => cache,
      15
    );

    assert.deepEqual(await service.getAccountAccess(userId), access);
    assert.deepEqual(calls, [`get:${userId}`, `set:${userId}:15`]);
  });

  it('falls back to the database when Redis fails', async () => {
    const failingCache: AccountAccessCache = {
      async get() { throw new Error('redis down'); },
      async set() { throw new Error('redis down'); },
      async delete() { throw new Error('redis down'); },
    };
    const service = createAccountAccessService(
      { findAccountAccess: async () => access },
      () => failingCache
    );

    assert.deepEqual(await service.getAccountAccess(userId), access);
    await service.invalidate(userId);
  });

  it('does not cache a missing student account', async () => {
    const { cache, calls } = memoryCache();
    const service = createAccountAccessService(
      { findAccountAccess: async () => null },
      () => cache
    );

    assert.equal(await service.getAccountAccess(userId), null);
    assert.deepEqual(calls, [`get:${userId}`]);
  });

  it('invalidates the cached entry so a role or status change applies immediately', async () => {
    const { cache, calls } = memoryCache(access);
    const service = createAccountAccessService(
      { findAccountAccess: async () => ({ ...access, role: UserRole.USER }) },
      () => cache
    );

    await service.invalidate(userId);
    assert.equal((await service.getAccountAccess(userId))?.role, UserRole.USER);
    assert.equal(calls[0], `delete:${userId}`);
  });
});

describe('Redis account access cache', () => {
  function fakeRedis(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    const setCalls: unknown[] = [];
    const client = {
      async get(key: string) {
        return store.get(key) ?? null;
      },
      async set(key: string, value: string, options: unknown) {
        setCalls.push({ key, options });
        store.set(key, value);
        return 'OK';
      },
      async del(key: string) {
        return store.delete(key) ? 1 : 0;
      },
    };
    return { client: client as unknown as RedisClientType, store, setCalls };
  }

  it('round-trips a valid entry with an EX expiration', async () => {
    const { client, setCalls } = fakeRedis();
    const cache = createRedisAccountAccessCache(client);

    await cache.set(access, 30);
    assert.deepEqual(await cache.get(userId), access);
    assert.deepEqual(setCalls, [{
      key: `account-access:v1:${userId}`,
      options: { expiration: { type: 'EX', value: 30 } },
    }]);
  });

  it('treats corrupt or mismatched entries as a cache miss', async () => {
    const otherUser = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
    const { client } = fakeRedis({
      [`account-access:v1:${userId}`]: '{not json',
      [`account-access:v1:${otherUser}`]: JSON.stringify(access),
    });
    const cache = createRedisAccountAccessCache(client);

    assert.equal(await cache.get(userId), undefined);
    assert.equal(await cache.get(otherUser), undefined);
  });

  it('rejects cached values with unknown statuses or roles', async () => {
    const { client } = fakeRedis({
      [`account-access:v1:${userId}`]: JSON.stringify({ ...access, role: 'OWNER' }),
    });
    const cache = createRedisAccountAccessCache(client);

    assert.equal(await cache.get(userId), undefined);
  });
});

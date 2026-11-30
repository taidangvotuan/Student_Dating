import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import type { RedisClientType } from 'redis';
import {
  containsBannedDomain,
  containsBannedKeyword,
  createContentPolicyService,
  extractHosts,
  normalizeForMatching,
} from '../src/shared/content-policy/content-policy.service.js';
import {
  createRedisRateLimitStore,
  rateLimit,
  type RateLimitStore,
} from '../src/shared/middleware/rate-limit.js';
import { AppError } from '../src/shared/errors/AppError.js';

describe('Content policy (M4, SEQ-16, SEQ-22)', () => {
  it('normalizes Vietnamese diacritics and case', () => {
    assert.equal(normalizeForMatching('Lừa Đảo CHUYỂN KHOẢN'), 'lua dao chuyen khoan');
  });

  it('matches banned keywords on word boundaries, ignoring accents', () => {
    assert.equal(containsBannedKeyword('Bạn chuyển khoản trước nhé!', ['chuyen khoan']), true);
    assert.equal(containsBannedKeyword('Đây là spam!', ['spam']), true);
    assert.equal(containsBannedKeyword('Tôi là spammer chuyên nghiệp', ['spam']), false);
    assert.equal(containsBannedKeyword('Xin chào', ['  ']), false);
  });

  it('detects banned domains and their subdomains in free text', () => {
    assert.deepEqual(extractHosts('xem https://Scam.Example.com/abc và bit.ly/x'), ['scam.example.com', 'bit.ly']);
    assert.equal(containsBannedDomain('vào http://login.scam.example.com nhé', ['example.com']), true);
    assert.equal(containsBannedDomain('liên hệ notexample.com', ['example.com']), false);
    assert.equal(containsBannedDomain('không có liên kết', ['example.com']), false);
  });

  it('throws 422 CONTENT_BLOCKED naming only the violating fields', async () => {
    const policy = createContentPolicyService({
      getValue: (async (key: string) => (key === 'tu_khoa_cam' ? ['lừa đảo'] : ['bit.ly'])) as never,
    });

    await assert.rejects(
      policy.assertAllowed([
        { field: 'bio', text: 'Thích đọc sách' },
        { field: 'connectionGoal', text: 'nhắn qua bit.ly/abc' },
        { field: 'body', text: 'Không phải LỪA ĐẢO đâu' },
      ]),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 422 &&
        error.code === 'CONTENT_BLOCKED' &&
        error.message === 'Content violates community rules: connectionGoal, body.'
    );
    await policy.assertAllowed([{ field: 'bio', text: 'Thích đọc sách' }]);
  });

  it('does not read configuration when there is no text to check', async () => {
    let reads = 0;
    const policy = createContentPolicyService({
      getValue: (async () => {
        reads += 1;
        return [];
      }) as never,
    });

    await policy.assertAllowed([{ field: 'bio', text: undefined }, { field: 'body', text: '   ' }]);
    assert.equal(reads, 0);
  });
});

describe('Rate limit middleware (m6)', () => {
  const rule = { name: 'test', limit: 2, windowSeconds: 60 };

  async function run(store: RateLimitStore | undefined, user = { id: 'user-1' }) {
    const headers: Record<string, string> = {};
    let result: unknown = 'not-called';
    await rateLimit(rule, () => store)(
      { user } as Request,
      { setHeader: (name: string, value: string) => { headers[name] = value; } } as unknown as Response,
      (error?: unknown) => { result = error; }
    );
    return { result, headers };
  }

  it('allows requests up to the limit and rejects the next one with 429 and Retry-After', async () => {
    let count = 0;
    const store: RateLimitStore = {
      increment: async () => ({ count: ++count, ttlSeconds: 42 }),
    };

    assert.equal((await run(store)).result, undefined);
    assert.equal((await run(store)).result, undefined);
    const blocked = await run(store);
    assert.ok(blocked.result instanceof AppError);
    assert.equal(blocked.result.statusCode, 429);
    assert.equal(blocked.result.code, 'RATE_LIMITED');
    assert.equal(blocked.headers['Retry-After'], '42');
  });

  it('fails open when Redis is unavailable and when no store is configured', async () => {
    const failing: RateLimitStore = {
      increment: async () => {
        throw new Error('redis down');
      },
    };
    assert.equal((await run(failing)).result, undefined);
    assert.equal((await run(undefined)).result, undefined);
  });

  it('keys the counter per rule and per user, and sets the expiry on the first hit', async () => {
    const calls: string[] = [];
    let value = 0;
    const client = {
      incr: async (key: string) => {
        calls.push(`incr:${key}`);
        return ++value;
      },
      expire: async (key: string, seconds: number) => {
        calls.push(`expire:${key}:${seconds}`);
        return 1;
      },
      ttl: async () => 60,
    } as unknown as RedisClientType;
    const store = createRedisRateLimitStore(client);

    await store.increment('rate-limit:v1:test:user-1', 60);
    await store.increment('rate-limit:v1:test:user-1', 60);
    assert.deepEqual(calls, [
      'incr:rate-limit:v1:test:user-1',
      'expire:rate-limit:v1:test:user-1:60',
      'incr:rate-limit:v1:test:user-1',
    ]);
  });
});

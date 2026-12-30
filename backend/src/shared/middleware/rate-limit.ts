import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import type { RedisClientType } from 'redis';
import { AppError } from '../errors/AppError.js';

const windowSeconds = 60;
const limits = { ip: 600, account: 240, report: 5 } as const;

/** Express walks the proxy chain from the socket towards the first untrusted hop. */
export function parseTrustedProxies(value: string | undefined): false | string[] {
  if (!value?.trim()) return false;
  const proxies = value.split(',').map((part) => part.trim());
  for (const proxy of proxies) {
    const [address, prefix, extra] = proxy.split('/');
    const family = isIP(address);
    if (!family || extra !== undefined || (prefix !== undefined &&
      (!/^[1-9]\d*$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128)))) {
      throw new Error('HTTP_TRUSTED_PROXIES must list explicit proxy IPs or nonzero CIDRs.');
    }
  }
  return proxies;
}

// Executed atomically. A rejected request never extends the window for the caller.
const consumeScript = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  if count <= tonumber(ARGV[2]) then return 0 end
  return math.max(1, redis.call('TTL', KEYS[1]))
`;

let redis: RedisClientType | undefined;
export function configureRateLimitRedis(client: RedisClientType): void {
  redis = client.withCommandOptions({ timeout: 1500 });
}

// Standalone app/test instances have no Redis runtime. Production attaches Redis
// before listening and never falls back to process-local quotas on disconnection.
const localCounters = new Map<string, { count: number; expires: number }>();
function consumeLocal(key: string, limit: number): number {
  const now = Date.now();
  // Entries expire in insertion order, so each expired key is visited only once.
  for (const [id, counter] of localCounters) {
    if (counter.expires > now) break;
    localCounters.delete(id);
  }
  const counter = localCounters.get(key) ?? { count: 0, expires: now + windowSeconds * 1000 };
  counter.count++;
  localCounters.set(key, counter);
  return counter.count > limit ? Math.ceil((counter.expires - now) / 1000) : 0;
}

async function enforce(scope: keyof typeof limits, id: string, res: Response): Promise<void> {
  const digest = createHash('sha256').update(id.toLowerCase()).digest('hex');
  const key = `student-dating:limits:${scope}:${digest}`;
  let retry: number;
  if (redis) {
    try {
      if (!redis.isReady) throw new Error('Redis unavailable');
      const result = await redis.eval(consumeScript, {
        keys: [key],
        arguments: [String(windowSeconds), String(limits[scope])],
      });
      if (typeof result !== 'number' || result < 0) throw new Error('Invalid Redis response');
      retry = result;
    } catch {
      throw new AppError(503, 'Request limits temporarily unavailable.', 'RATE_LIMIT_UNAVAILABLE');
    }
  } else {
    retry = consumeLocal(key, limits[scope]);
  }
  if (retry > 0) {
    res.setHeader('Retry-After', String(retry));
    throw new AppError(429, 'Too many requests. Please try again later.', 'RATE_LIMITED');
  }
}

export function limitAccount(studentId: string, res: Response) {
  return enforce('account', studentId, res);
}

export async function limitApiByIp(req: Request, res: Response, next: NextFunction) {
  try {
    await enforce('ip', req.ip ?? req.socket.remoteAddress ?? 'unknown', res);
  } catch (error) {
    return next(error);
  }
  next();
}

export async function limitReportSubmission(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return next(new AppError(401, 'Authentication required.'));
  try {
    await enforce('report', req.user.id, res);
  } catch (error) {
    return next(error);
  }
  next();
}

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { createRedisClient, getRedisUrl } from '../../src/redis/redis.client.js';
import { AppError } from '../../src/shared/errors/AppError.js';
import { configureRateLimitRedis, limitReportSubmission } from '../../src/shared/middleware/rate-limit.js';

assert.equal(process.env.PILOT_E2E_DISPOSABLE, '1', 'Use a disposable local Redis server only.');
const url = getRedisUrl();
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname));
const clients = [createRedisClient(url), createRedisClient(url)];
const reporter = randomUUID();
async function submit(id: string) {
  const req = { user: { id } } as Request;
  const headers = new Headers();
  const res = { setHeader: headers.set.bind(headers) } as unknown as Response;
  let status = 201;
  await limitReportSubmission(req, res, (error) => {
    if (!error) return;
    assert.ok(error instanceof AppError);
    status = error.statusCode;
    if (status === 429) {
      assert.equal(error.code, 'RATE_LIMITED');
      const retry = Number(headers.get('Retry-After'));
      assert.ok(retry > 0 && retry <= 60);
    }
  });
  return status;
}

try {
  await Promise.all(clients.map((client) => client.connect()));
  const attempts = Array.from({ length: 20 }, (_, index) => {
    configureRateLimitRedis(clients[index % clients.length]);
    return submit(reporter);
  });
  const statuses = await Promise.all(attempts);
  assert.equal(statuses.filter((status) => status === 201).length, 5);
  assert.equal(statuses.filter((status) => status === 429).length, 15);
  assert.equal(await submit(randomUUID()), 201);
  await clients[1].close();
  assert.equal(await submit(randomUUID()), 503);
  process.stdout.write('PASS concurrent report limits across Redis clients and unavailable store\n');
} finally {
  await Promise.all(clients.filter((client) => client.isOpen).map((client) => client.close()));
}

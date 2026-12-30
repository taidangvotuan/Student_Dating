import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { it, type TestContext } from 'node:test';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { app } from '../src/app/app.js';
import { createReportRouter } from '../src/modules/report/report.router.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { createAuthenticate, createIdentityAuthenticate } from '../src/shared/middleware/authenticate.js';
import { limitApiByIp, parseTrustedProxies } from '../src/shared/middleware/rate-limit.js';

async function serve(t: TestContext, application: express.Express) {
  const server = createServer(application);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return 'http://127.0.0.1:' + address.port;
}

it('accepts only explicit proxy addresses and CIDRs, with no trust by default', () => {
  assert.equal(parseTrustedProxies(undefined), false);
  assert.equal(parseTrustedProxies('  '), false);
  assert.deepEqual(parseTrustedProxies('192.0.2.7, 2001:db8::/48'), ['192.0.2.7', '2001:db8::/48']);
  for (const value of ['true', '1', '*', '0.0.0.0/0', '::/0', '192.0.2.0/33', '::1/129', '::1,']) {
    assert.throws(() => parseTrustedProxies(value), /HTTP_TRUSTED_PROXIES/);
  }
});

it('limits all API calls by peer before JSON parsing, ignores forged headers and preserves health', async (t) => {
  app.set('trust proxy', parseTrustedProxies(undefined));
  const url = await serve(t, app);
  const peer = { ip: '127.0.0.1' } as Request;
  for (let i = 0; i < 600; i++) {
    await limitApiByIp(peer, {} as Response, (err) => assert.equal(err, undefined));
  }
  const result = await fetch(url + '/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.9' },
    body: '{',
  });
  assert.equal(result.status, 429);
  assert.equal((await result.json()).code, 'RATE_LIMITED');
  const retry = Number(result.headers.get('retry-after'));
  assert.ok(retry > 0 && retry <= 60);
  assert.equal((await fetch(url + '/api/missing-route')).status, 429);
  assert.equal((await fetch(url + '/health')).status, 200);
});

it('shares the account quota across verified tokens and both authentication flows before account reads', async (t) => {
  const student = randomUUID();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let reads = 0;
  const auth = createAuthenticate(async () => student, async () => {
    reads++;
    return { role: 'USER' };
  });
  const identity = createIdentityAuthenticate(async () => student.toUpperCase());
  const call = async (handler: typeof auth) => {
    const req = { headers: { authorization: 'Bearer ' + randomUUID() } } as Request;
    let error: unknown;
    const headers = new Headers();
    const setHeader = headers.set.bind(headers);
    await handler(req, { setHeader } as unknown as Response, (err) => { error = err; });
    if (error) {
      assert.equal(req.user, undefined);
      assert.equal(headers.get('Retry-After'), '1');
    }
    return error;
  };
  for (let i = 0; i < 240; i++) assert.equal(await call(auth), undefined);
  now += 59_500;
  for (const handler of [identity, auth]) {
    const error = await call(handler);
    assert.ok(error instanceof AppError && error.statusCode === 429);
  }
  assert.equal(reads, 240);
  now += 500;
  assert.equal(await call(identity), undefined);
});

it('counts concurrent report attempts per student while leaving review and other accounts separate', async (t) => {
  const first = randomUUID();
  const second = randomUUID();
  const auth = createAuthenticate(async (token) => token === 'other' ? second : first, async () => ({ role: 'USER' }));
  const api = express();
  api.use('/api/reports', createReportRouter(auth));
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    res.sendStatus(err instanceof AppError ? err.statusCode : err instanceof ZodError ? 422 : 500);
  };
  api.use(errors);
  const url = await serve(t, api) + '/api/reports';
  const post = (token: string) => fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
  const results = await Promise.all(Array.from({ length: 20 }, () => post(randomUUID())));
  assert.equal(results.filter((result) => result.status === 422).length, 5);
  assert.equal(results.filter((result) => result.status === 429).length, 15);
  assert.equal((await post('other')).status, 422);
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer first' } })).status, 403);
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
});

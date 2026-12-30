import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import express, { type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { createAuthenticate } from '../src/shared/middleware/authenticate.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { adminRepository } from '../src/modules/admin/admin.repository.js';
import { AdminService } from '../src/modules/admin/admin.service.js';
import { createAdminRouter } from '../src/modules/admin/admin.router.js';
import type { AccountLookup } from '../src/modules/admin/admin.schemas.js';

describe('POST /api/admin/accounts/lookup', () => {
  const actor = '10000000-0000-4000-8000-000000000001';
  const target = '20000000-0000-4000-8000-00000000000a';
  const calls: [string, AccountLookup][] = [];
  const service = new AdminService({
    ...adminRepository,
    async lookupAccount(id, input) {
      calls.push([id, input]);
      return { items: [], total: 0 };
    },
  });
  const auth = createAuthenticate(
    async (token) => token === 'admin' ? actor : target,
    async (id) => ({ role: id === actor ? 'ADMIN' : 'MODERATOR' })
  );
  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter(service, auth));
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    res.sendStatus(err instanceof AppError ? err.statusCode : err instanceof ZodError ? 422 : 500);
  };
  app.use(errors);
  const server = createServer(app);
  let url: string;
  before(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    url = 'http://127.0.0.1:' + address.port + '/api/admin/accounts/lookup';
  });
  after(async () => {
    server.close();
    await once(server, 'close');
  });
  beforeEach(() => { calls.length = 0; });

  function lookup(input: unknown, token = 'admin') {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(input),
    });
  }

  it('forwards verified actor and normalized email through the service', async () => {
    const result = await lookup({ email: ' Student@UIT.edu.vn ' });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { status: 'success', data: { items: [], total: 0 } });
    assert.deepEqual(calls, [[actor, { email: 'student@uit.edu.vn' }]]);
  });
  it('also accepts an exact account ID', async () => {
    assert.equal((await lookup({ id: target.toUpperCase() })).status, 200);
    assert.deepEqual(calls, [[actor, { id: target }]]);
  });
  it('rejects missing, partial and ambiguous identifiers before querying', async () => {
    for (const body of [{}, { email: 'partial' }, { id: target, email: 'a@b.edu.vn' }]) {
      assert.equal((await lookup(body)).status, 422);
    }
    assert.equal(calls.length, 0);
  });
  it('denies anonymous and non-admin callers before lookup', async () => {
    assert.equal((await lookup({ id: target }, '')).status, 401);
    assert.equal((await lookup({ id: target }, 'moderator')).status, 403);
    assert.equal(calls.length, 0);
  });
});

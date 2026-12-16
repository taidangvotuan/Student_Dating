import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { it } from 'node:test';
import { UserRole } from '@prisma/client';
import { app } from '../src/app/app.js';
import { getPrismaClient } from '../src/database/prisma.js';
import { UserIdParamsSchema } from '../src/modules/user/user.schemas.js';
import { getSupabaseAdminClient } from '../src/supabase/supabase.js';

const studentId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

function request(method: string, url: string, body?: object) {
  const req = new IncomingMessage(new Socket());
  req.method = method;
  req.url = url;
  req.headers.authorization = 'Bearer synthetic-test-token';
  if (body) {
    const json = JSON.stringify(body);
    req.headers['content-type'] = 'application/json';
    req.headers['content-length'] = String(Buffer.byteLength(json));
    req.push(json);
    req.push(null);
  }

  const res = new ServerResponse(req);
  return new Promise<{ status: number; body: string }>((resolve) => {
    res.end = (chunk?: unknown) => {
      resolve({ status: res.statusCode, body: String(chunk) });
      return res;
    };
    app(req, res);
  });
}

it('validates the user ID parameter used for administrative actions', () => {
  assert.deepEqual(UserIdParamsSchema.parse({ userId: studentId }), {
    userId: studentId,
  });
  assert.equal(UserIdParamsSchema.safeParse({ userId: 'not-a-uuid' }).success, false);
});

it('enforces enrollment and rejects retired card and distance inputs', async (t) => {
  const auth = getSupabaseAdminClient({
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-test-key',
  }).auth;
  const db = getPrismaClient({ DATABASE_URL: 'postgresql://localhost:54322/postgres' });
  let role: UserRole | undefined;
  t.mock.method(auth, 'getClaims', async () => ({
    data: { claims: { sub: studentId } },
    error: null,
  }));
  const queryRaw = db.$queryRaw;
  db.$queryRaw = (async () => role ? [{ role }] : []) as typeof queryRaw;
  t.after(() => {
    db.$queryRaw = queryRaw;
  });

  const paths = ['/api/users/me', '/api/users/verification'];
  for (const path of paths) {
    assert.equal((await request('GET', path)).status, 403);
  }

  role = UserRole.MODERATOR;
  for (const path of paths) {
    const response = await request('GET', path);
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), {
      status: 'success',
      data: { id: studentId, role, emailVerified: true },
    });
  }

  const submission = await request('POST', '/api/users/verification', {
    cardUrl: 'https://example.com/card.jpg',
  });
  assert.equal(submission.status, 404);

  // Staff accounts have no dating profile or discovery feed.
  for (const path of ['/api/profile/preferences', '/api/discovery/criteria']) {
    const response = await request('PUT', path, { minAge: 18, maxDistanceKm: null });
    assert.equal(response.status, 403);
    assert.equal(JSON.parse(response.body).code, 'STAFF_NOT_ALLOWED');
  }

  role = UserRole.USER;
  for (const path of ['/api/profile/preferences', '/api/discovery/criteria']) {
    const response = await request('PUT', path, { minAge: 18, maxDistanceKm: null });
    assert.equal(response.status, 422);
  }
});

it('keeps staff accounts out of every dating API', async (t) => {
  const auth = getSupabaseAdminClient({
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-test-key',
  }).auth;
  const db = getPrismaClient({ DATABASE_URL: 'postgresql://localhost:54322/postgres' });
  t.mock.method(auth, 'getClaims', async () => ({
    data: { claims: { sub: studentId } },
    error: null,
  }));
  const queryRaw = db.$queryRaw;
  t.after(() => {
    db.$queryRaw = queryRaw;
  });

  const blocked: Array<[string, string]> = [
    ['GET', '/api/discovery'],
    ['GET', '/api/interactions/likes'],
    ['GET', '/api/interactions/blocks'],
    ['GET', '/api/interactions/likes/received'],
    ['POST', `/api/interactions/${studentId}/like`],
    ['GET', '/api/chat'],
    ['GET', '/api/profile'],
    ['PATCH', '/api/profile'],
    ['POST', '/api/media/upload-url'],
    ['POST', '/api/media/finalize'],
  ];
  for (const role of [UserRole.MODERATOR, UserRole.ADMIN]) {
    db.$queryRaw = (async () => [{ role }]) as typeof queryRaw;
    for (const [method, path] of blocked) {
      const response = await request(method, path, method === 'GET' ? undefined : {});
      assert.equal(response.status, 403, `${role} ${method} ${path}`);
      assert.equal(JSON.parse(response.body).code, 'STAFF_NOT_ALLOWED');
    }
  }
});

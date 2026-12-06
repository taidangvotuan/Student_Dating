import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, createAuthenticate } from '../src/shared/middleware/authenticate.js';
import { AppError } from '../src/shared/errors/AppError.js';
import type { Request, Response } from 'express';

describe('Authentication Middleware', () => {
  it('should reject requests without Authorization header with 401 AppError', async () => {
    const req = { headers: {} } as Request;
    const res = {} as Response;
    let caughtError: unknown;

    await authenticate(req, res, (err) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal((caughtError as AppError).statusCode, 401);
    assert.ok((caughtError as AppError).message.includes('Missing or invalid Authorization'));
  });

  it('should reject requests with malformed Authorization header with 401 AppError', async () => {
    const req = { headers: { authorization: 'Basic 12345' } } as Request;
    const res = {} as Response;
    let caughtError: unknown;

    await authenticate(req, res, (err) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal((caughtError as AppError).statusCode, 401);
  });

  it('should reject empty Bearer token with 401 AppError', async () => {
    const req = { headers: { authorization: 'Bearer ' } } as Request;
    const res = {} as Response;
    let caughtError: unknown;

    await authenticate(req, res, (err) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal((caughtError as AppError).statusCode, 401);
  });

  it('should reject invalid Bearer token with 401 AppError', async () => {
    const req = { headers: { authorization: 'Bearer invalid.token.value' } } as Request;
    const res = {} as Response;
    let caughtError: unknown;

    await authenticate(req, res, (err) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal((caughtError as AppError).statusCode, 401);
  });
});

it('rejects ineligible accounts with a verified token and derives roles from current account state', async () => {
  const studentId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const auth = createAuthenticate(async () => studentId, async () => null);
  const req = { headers: { authorization: 'Bearer verified-token' } } as Request;
  let caught: unknown;
  await auth(req, {} as Response, (error) => { caught = error; });
  assert.ok(caught instanceof AppError);
  assert.equal(caught.statusCode, 403);
  assert.equal(req.user, undefined);

  const eligibleAuth = createAuthenticate(async () => studentId, async () => ({ role: 'MODERATOR' }));
  await eligibleAuth(req, {} as Response, (error) => assert.equal(error, undefined));
  assert.deepEqual(req.user, { id: studentId });
  assert.equal(req.userRole, 'MODERATOR');
});

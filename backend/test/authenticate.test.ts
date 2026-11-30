import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AccountStatus, UserRole, VerificationStatus } from '@prisma/client';
import {
  authenticate,
  createAuthenticate,
} from '../src/shared/middleware/authenticate.js';
import { AppError } from '../src/shared/errors/AppError.js';
import type { AccountAccess } from '../src/shared/auth/account-access.repository.js';
import type { Request, Response } from 'express';

const userId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

function activeAccount(overrides: Partial<AccountAccess> = {}): AccountAccess {
  return {
    userId,
    accountStatus: AccountStatus.HOAT_DONG,
    role: UserRole.MODERATOR,
    verificationStatus: VerificationStatus.DA_XAC_THUC,
    ...overrides,
  };
}

async function run(
  middleware: ReturnType<typeof createAuthenticate>,
  req: Request
): Promise<unknown> {
  let result: unknown = 'not-called';
  await middleware(req, {} as Response, (error?: unknown) => {
    result = error;
  });
  return result;
}

describe('createAuthenticate (C1, m7, SEQ-14)', () => {
  const bearer = { headers: { authorization: 'Bearer valid-token' } };

  it('attaches the user, DB role and account state for an active account', async () => {
    const middleware = createAuthenticate({
      verifyToken: async (token) => (token === 'valid-token' ? userId : null),
      getAccountAccess: async () => activeAccount(),
    });
    const req = { ...bearer } as Request;

    assert.equal(await run(middleware, req), undefined);
    assert.deepEqual(req.user, { id: userId });
    assert.equal(req.userRole, UserRole.MODERATOR);
    assert.equal(req.account?.verificationStatus, VerificationStatus.DA_XAC_THUC);
  });

  for (const [status, code] of [
    [AccountStatus.TAM_KHOA, 'ACCOUNT_LOCKED'],
    [AccountStatus.KHOA_VINH_VIEN, 'ACCOUNT_LOCKED'],
    [AccountStatus.CHO_XAC_THUC, 'EMAIL_NOT_VERIFIED'],
    [AccountStatus.NGUNG_SU_DUNG, 'ACCOUNT_DEACTIVATED'],
  ] as const) {
    it(`rejects ${status} accounts with 403 ${code}`, async () => {
      const middleware = createAuthenticate({
        verifyToken: async () => userId,
        getAccountAccess: async () => activeAccount({ accountStatus: status }),
      });
      const req = { ...bearer } as Request;
      const error = await run(middleware, req);

      assert.ok(error instanceof AppError);
      assert.equal(error.statusCode, 403);
      assert.equal(error.code, code);
      assert.equal(req.user, undefined);
    });
  }

  it('rejects a valid token without a student account with 403 ACCOUNT_NOT_FOUND', async () => {
    const middleware = createAuthenticate({
      verifyToken: async () => userId,
      getAccountAccess: async () => null,
    });
    const error = await run(middleware, { ...bearer } as Request);

    assert.ok(error instanceof AppError);
    assert.equal(error.code, 'ACCOUNT_NOT_FOUND');
  });

  it('maps verifier failures to 401 without reading the account', async () => {
    let accountRead = false;
    const middleware = createAuthenticate({
      verifyToken: async () => {
        throw new Error('JWKS unavailable');
      },
      getAccountAccess: async () => {
        accountRead = true;
        return activeAccount();
      },
    });
    const error = await run(middleware, { ...bearer } as Request);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.code, 'AUTH_TOKEN_INVALID');
    assert.equal(accountRead, false);
  });

  it('passes database errors to the error handler instead of authenticating', async () => {
    const failure = new Error('database unavailable');
    const middleware = createAuthenticate({
      verifyToken: async () => userId,
      getAccountAccess: async () => {
        throw failure;
      },
    });
    const req = { ...bearer } as Request;

    assert.equal(await run(middleware, req), failure);
    assert.equal(req.user, undefined);
  });
});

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

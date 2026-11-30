import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, VerificationStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { requireRole } from '../src/shared/middleware/rbac.js';
import { requireVerifiedStudent } from '../src/shared/middleware/require-verified-student.js';
import { AppError } from '../src/shared/errors/AppError.js';
import type { AccountAccess } from '../src/shared/auth/account-access.repository.js';

function account(overrides: Partial<AccountAccess> = {}): AccountAccess {
  return {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    accountStatus: 'HOAT_DONG',
    role: UserRole.USER,
    verificationStatus: VerificationStatus.DA_XAC_THUC,
    ...overrides,
  };
}

function runMiddleware(
  middleware: (req: Request, res: Response, next: (error?: unknown) => void) => void,
  req: Request
): unknown {
  let result: unknown = 'not-called';
  middleware(req, {} as Response, (error?: unknown) => {
    result = error;
  });
  return result;
}

describe('RBAC middleware (C6, Constraint-08)', () => {
  it('allows an authenticated user with an allowed role', () => {
    const req = { user: {}, userRole: UserRole.MODERATOR } as Request;
    assert.equal(runMiddleware(requireRole(UserRole.MODERATOR), req), undefined);
  });

  it('rejects ADMIN on moderator-only routes with 403 FORBIDDEN_ROLE', () => {
    const req = { user: {}, userRole: UserRole.ADMIN } as Request;
    const error = runMiddleware(requireRole(UserRole.MODERATOR), req);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, 'FORBIDDEN_ROLE');
  });

  it('rejects a user without an allowed role with 403', () => {
    const req = { user: {}, userRole: UserRole.USER } as Request;
    const error = runMiddleware(requireRole(UserRole.ADMIN), req);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 403);
  });

  it('rejects requests that were not authenticated with 401', () => {
    const error = runMiddleware(requireRole(UserRole.ADMIN), {} as Request);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
  });
});

describe('requireVerifiedStudent (C2, Constraint-02)', () => {
  it('allows a student whose card is DA_XAC_THUC', () => {
    const req = { user: { id: 'id' }, account: account() } as Request;
    assert.equal(runMiddleware(requireVerifiedStudent, req), undefined);
  });

  for (const status of [
    VerificationStatus.CHUA_XAC_THUC,
    VerificationStatus.CHO_DUYET,
    VerificationStatus.TU_CHOI,
    null,
  ]) {
    it(`rejects verification status ${status ?? 'missing'} with 403 VERIFICATION_REQUIRED`, () => {
      const req = {
        user: { id: 'id' },
        account: account({ verificationStatus: status }),
      } as Request;
      const error = runMiddleware(requireVerifiedStudent, req);

      assert.ok(error instanceof AppError);
      assert.equal(error.statusCode, 403);
      assert.equal(error.code, 'VERIFICATION_REQUIRED');
    });
  }

  it('requires authenticate to run first', () => {
    const error = runMiddleware(requireVerifiedStudent, {} as Request);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
  });
});

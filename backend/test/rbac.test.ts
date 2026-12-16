import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { getUserRoleFromClaims } from '../src/shared/middleware/authenticate.js';
import { requireRole, requireStudent } from '../src/shared/middleware/rbac.js';
import { AppError } from '../src/shared/errors/AppError.js';

describe('RBAC middleware', () => {
  it('reads only recognized roles from trusted app metadata', () => {
    assert.equal(getUserRoleFromClaims({ user_role: UserRole.ADMIN }), UserRole.ADMIN);
    assert.equal(getUserRoleFromClaims({ user_role: UserRole.MODERATOR }), UserRole.MODERATOR);
    assert.equal(getUserRoleFromClaims({ user_role: 'owner' }), undefined);
    assert.equal(getUserRoleFromClaims(null), undefined);
  });

  it('allows an authenticated user with an allowed role', () => {
    const req = { user: {}, userRole: UserRole.MODERATOR } as Request;
    let nextCalled = false;

    requireRole(UserRole.MODERATOR)(req, {} as Response, (error) => {
      assert.equal(error, undefined);
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
  });

  it('rejects a user without an allowed role with 403', () => {
    const req = { user: {}, userRole: UserRole.USER } as Request;
    let caughtError: unknown;

    requireRole(UserRole.ADMIN)(req, {} as Response, (error) => {
      caughtError = error;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal(caughtError.statusCode, 403);
  });

  it('lets students through to dating features', () => {
    const req = { user: {}, userRole: UserRole.USER } as Request;
    let nextError: unknown = 'not called';

    requireStudent(req, {} as Response, (error) => {
      nextError = error;
    });

    assert.equal(nextError, undefined);
  });

  for (const role of [UserRole.MODERATOR, UserRole.ADMIN]) {
    it(`keeps ${role} accounts out of dating features with 403`, () => {
      const req = { user: {}, userRole: role } as Request;
      let caughtError: unknown;

      requireStudent(req, {} as Response, (error) => {
        caughtError = error;
      });

      assert.ok(caughtError instanceof AppError);
      assert.equal(caughtError.statusCode, 403);
      assert.equal(caughtError.code, 'STAFF_NOT_ALLOWED');
    });
  }

  it('rejects requests that were not authenticated with 401', () => {
    const req = {} as Request;
    let caughtError: unknown;

    requireRole(UserRole.ADMIN)(req, {} as Response, (error) => {
      caughtError = error;
    });

    assert.ok(caughtError instanceof AppError);
    assert.equal(caughtError.statusCode, 401);
  });
});

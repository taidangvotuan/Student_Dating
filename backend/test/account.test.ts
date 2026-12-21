import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { createAccountService } from '../src/modules/account/account.service.js';
import { assertRecentPasswordSignIn } from '../src/modules/account/account.reauthentication.js';
import { AppError } from '../src/shared/errors/AppError.js';

const status = {
  id: 'student-id',
  role: 'USER',
  email: 'synthetic@uit.edu.vn',
  emailVerified: true,
  accountStatus: 'HOAT_DONG',
  deactivated: false,
};
function fixture(rows: unknown[][]) {
  const writes: unknown[] = [];
  const disconnected: string[] = [];
  const db = {
    async $queryRaw() {
      return rows.shift() ?? [];
    },
    async $executeRaw(...args: unknown[]) {
      writes.push(args);
      return 1;
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>) {
      return fn(db);
    },
  };
  return {
    service: createAccountService(db as unknown as PrismaClient, (id) => {
      disconnected.push(id);
    }),
    writes,
    disconnected,
  };
}
const rejectsStatus = (code: number) => (error: unknown) =>
  error instanceof AppError && error.statusCode === code;
const token = (claims: unknown) =>
  `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

describe('Account lifecycle', () => {
  it('treats a confirmed student email as the verification', async () => {
    const confirmed = fixture([[status]]);
    const result = await confirmed.service.status('student-id');
    assert.equal(result.verified, true);
    assert.equal('identity' in result, false);
    const unconfirmed = fixture([[{ ...status, emailVerified: false }]]);
    assert.equal((await unconfirmed.service.status('student-id')).verified, false);
  });

  it('disconnects a deactivated active account and does not let sanctions change lifecycle', async () => {
    const active = fixture([
      [],
      [{ account_status: 'HOAT_DONG', role: 'USER' }],
      [{ ...status, deactivated: true }],
    ]);
    assert.equal(
      (await active.service.deactivate('student-id')).canReactivate,
      true
    );
    assert.deepEqual(active.disconnected, ['student-id']);
    const banned = fixture([
      [],
      [{ account_status: 'KHOA_VINH_VIEN', role: 'USER' }],
    ]);
    await assert.rejects(
      () => banned.service.deactivate('student-id'),
      rejectsStatus(403)
    );
    assert.equal(banned.writes.length, 0);
    assert.deepEqual(banned.disconnected, []);
    const restoreBanned = fixture([[{ eligible: false }]]);
    await assert.rejects(
      () => restoreBanned.service.reactivate('student-id'),
      rejectsStatus(403)
    );
    assert.equal(restoreBanned.writes.length, 0);
  });

  it('prevents the final active administrator from deactivating', async () => {
    const last = fixture([
      [],
      [{ account_status: 'HOAT_DONG', role: 'ADMIN' }],
      [{ exists: false }],
    ]);
    await assert.rejects(
      () => last.service.deactivate('student-id'),
      rejectsStatus(409)
    );
    assert.equal(last.writes.length, 0);
    assert.deepEqual(last.disconnected, []);
  });

  it('binds fresh password reauthentication to the verified current session', () => {
    const now = 2_000_000_000_000;
    assert.doesNotThrow(() =>
      assertRecentPasswordSignIn(
        token({ amr: [{ method: 'password', timestamp: now / 1000 - 60 }] }),
        now
      )
    );
    for (const claims of [
      {},
      { amr: [{ method: 'password', timestamp: now / 1000 - 301 }] },
      { amr: [{ method: 'password', timestamp: now / 1000 + 61 }] },
      { amr: [{ method: 'token_refresh', timestamp: now / 1000 }] },
    ]) {
      assert.throws(
        () => assertRecentPasswordSignIn(token(claims), now),
        rejectsStatus(401)
      );
    }
    assert.throws(
      () => assertRecentPasswordSignIn('invalid', now),
      rejectsStatus(401)
    );
  });
});

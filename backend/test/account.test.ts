import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { createAccountService } from '../src/modules/account/account.service.js';
import {
  EnrollSchema,
  IdentityRequestSchema,
} from '../src/modules/account/account.schemas.js';
import { assertRecentPasswordSignIn } from '../src/modules/account/account.reauthentication.js';
import { AppError } from '../src/shared/errors/AppError.js';

const status = {
  id: 'student-id',
  role: 'USER',
  email: 'synthetic@uit.edu.vn',
  emailVerified: true,
  accountStatus: 'HOAT_DONG',
  deactivated: false,
  identity: null,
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
  it('validates roster ids and correction requests without accepting role/email overrides', () => {
    assert.equal(
      EnrollSchema.safeParse({ studentNumber: '23520001' }).success,
      true
    );
    assert.equal(
      EnrollSchema.safeParse({ studentNumber: '23520001', role: 'ADMIN' })
        .success,
      false
    );
    assert.equal(
      IdentityRequestSchema.safeParse({
        changes: { email: 'other@uit.edu.vn' },
        reason: 'Correction',
      }).success,
      false
    );
    assert.equal(
      IdentityRequestSchema.safeParse({
        changes: { birthDate: '2000-02-30' },
        reason: 'Correction',
      }).success,
      false
    );
    assert.equal(
      IdentityRequestSchema.safeParse({ changes: {}, reason: 'Correction' })
        .success,
      false
    );
  });

  it('rejects a mismatched/unconfirmed roster account without writing identity', async () => {
    const { service, writes } = fixture([[], [{ eligible: false }]]);
    await assert.rejects(
      () => service.enroll('student-id', '23520001'),
      rejectsStatus(403)
    );
    assert.equal(writes.length, 0);
  });

  it('rejects already assigned identities and permits idempotent enrollment', async () => {
    const conflict = fixture([
      [],
      [{ eligible: true }],
      [{ student_id: 'other-id', student_number: '23520001' }],
    ]);
    await assert.rejects(
      () => conflict.service.enroll('student-id', '23520001'),
      rejectsStatus(409)
    );
    assert.equal(conflict.writes.length, 0);
    const repeat = fixture([
      [],
      [{ eligible: true }],
      [{ student_id: 'student-id', student_number: '23520001' }],
      [status],
    ]);
    assert.equal(
      (await repeat.service.enroll('student-id', '23520001')).id,
      'student-id'
    );
    assert.equal(repeat.writes.length, 4);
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

  it('rejects duplicate correction requests and inactive accounts', async () => {
    const input = {
      changes: { fullName: 'Corrected Student' },
      reason: 'Roster typo',
    };
    const duplicate = fixture([
      [{ eligible: true }],
      [{ student_id: 'student-id' }],
      [{ id: 'pending-id' }],
    ]);
    await assert.rejects(
      () => duplicate.service.requestIdentity('student-id', input),
      rejectsStatus(409)
    );
    assert.equal(duplicate.writes.length, 0);
    const inactive = fixture([[{ eligible: false }]]);
    await assert.rejects(
      () => inactive.service.requestIdentity('student-id', input),
      rejectsStatus(403)
    );
  });
});

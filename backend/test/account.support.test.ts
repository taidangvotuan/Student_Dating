import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  AccountRequestSchema,
  AccountResponseSchema,
  createAccountSupport,
} from '../src/modules/account/account.support.js';
import { AppError } from '../src/shared/errors/AppError.js';

function fixture(rows: unknown[][]) {
  const args: unknown[][] = [];
  const db = {
    async $queryRaw(_query: TemplateStringsArray, ...values: unknown[]) {
      args.push(values);
      return rows.shift() ?? [];
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>) {
      return fn(db);
    },
  };
  return { support: createAccountSupport(db as unknown as PrismaClient), args };
}
const status = (code: number) => (err: unknown) =>
  err instanceof AppError && err.statusCode === code;

describe('Private account requests', () => {
  const deletion = { kind: 'DELETION', confirm: true } as const;
  const appeal = { kind: 'APPEAL', message: 'Please review this decision' } as const;
  it('rejects implicit deletion, impersonation and invalid appeals or responses', () => {
    for (const data of [
      { kind: 'DELETION' },
      { ...deletion, confirm: false },
      { ...deletion, studentId: 'other' },
      { ...appeal, reviewedBy: 'self' },
      { ...appeal, message: ' ' },
      { ...appeal, message: 'x'.repeat(1001) },
    ]) assert.equal(AccountRequestSchema.safeParse(data).success, false);
    assert.equal(AccountResponseSchema.safeParse({ response: '  ' }).success, false);
    assert.equal(AccountResponseSchema.safeParse({ response: 'ok', closedAt: 1 }).success, false);
    assert.deepEqual(AccountRequestSchema.parse(deletion), deletion);
    assert.deepEqual(AccountRequestSchema.parse({ ...appeal, message: ' trimmed ' }), { kind: 'APPEAL', message: 'trimmed' });
  });
  it('accepts confirmed locked accounts and binds all operations to the signed-in owner', async () => {
    for (const accountStatus of ['TAM_KHOA', 'KHOA_VINH_VIEN']) {
      for (const request of [appeal, deletion]) {
        const { support, args } = fixture([[{ accountStatus, verified: true }], [{ id: 'ticket' }]]);
        assert.deepEqual(await support.submit('owner', request), { id: 'ticket' });
        await support.mine('owner');
        assert.ok(args.every((values) => values.includes('owner')));
      }
    }
  });
  it('does not grant appeal eligibility to active or unverified accounts', async () => {
    const active = fixture([[{ accountStatus: 'HOAT_DONG', verified: true }]]);
    await assert.rejects(active.support.submit('owner', appeal), status(403));
    const unverified = fixture([[{ accountStatus: 'TAM_KHOA', verified: false }]]);
    await assert.rejects(unverified.support.submit('owner', deletion), status(403));
    assert.equal(active.args.length, 1);
    assert.equal(unverified.args.length, 1);
  });
  it('returns a conflict when a pending request already exists', async () => {
    const { support } = fixture([[{ accountStatus: 'HOAT_DONG', verified: true }], []]);
    await assert.rejects(support.submit('owner', deletion), status(409));
  });
  it('requires a currently active admin to read or close requests', async () => {
    const { support } = fixture([[], [], [{ role: 'MODERATOR' }], [], [], []]);
    await assert.rejects(support.queue('staff', 0), status(403));
    await assert.rejects(support.respond('staff', 'ticket', 'test'), status(403));
  });
});

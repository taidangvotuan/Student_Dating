import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from '../src/shared/errors/AppError.js';
import { createAdminRepository } from '../src/modules/admin/admin.repository.js';

function catalog(error: Error) {
  const db = {
    async $queryRaw(sql: TemplateStringsArray) {
      if (/^\s*SELECT/i.test(sql[0])) return [{ role: 'ADMIN' }];
      throw error;
    },
    $transaction<T>(work: (tx: unknown) => Promise<T>) { return work(this); },
  };
  return createAdminRepository(db as unknown as PrismaClient);
}

const unique = new Prisma.PrismaClientKnownRequestError('Raw query failed', {
  clientVersion: 'test', code: 'P2010', meta: { code: '23505' },
});
const conflict = (code: string) => (error: unknown) =>
  error instanceof AppError && error.statusCode === 409 && error.code === code;

describe('admin catalog conflicts', () => {
  for (const id of [null, 'existing']) {
    it(`reports duplicate group and interest names on ${id ? 'rename' : 'create'}`, async () => {
      const repo = catalog(unique);
      await assert.rejects(repo.saveGroup('admin', id, { name: 'Music' }), conflict('INTEREST_GROUP_NAME_TAKEN'));
      await assert.rejects(repo.saveInterest('admin', id, { name: 'Piano' }), conflict('INTEREST_NAME_TAKEN'));
    });
  }
  it('reports duplicate semester names', async () => {
    await assert.rejects(catalog(unique).createSemester('admin', {
      name: 'A', startsOn: '2026-01-01', endsOn: '2026-06-01',
    }), conflict('SEMESTER_NAME_TAKEN'));
  });
  it('keeps unrelated failures visible to the server', async () => {
    const failure = new Prisma.PrismaClientKnownRequestError('database unavailable', {
      clientVersion: 'test', code: 'P2010', meta: { code: '08006' },
    });
    await assert.rejects(catalog(failure).saveInterest('admin', null, { name: 'Piano' }),
      (error) => error === failure);
  });
});

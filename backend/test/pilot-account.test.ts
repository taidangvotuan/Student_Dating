import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma } from '@prisma/client';
import { resolvePilotAccount } from '../src/shared/middleware/pilot-account.js';

describe('Pilot account lifecycle lock', () => {
  it('waits for the student lock before querying eligibility in a fresh statement', async () => {
    const statements: string[] = [];
    let release!: () => void;
    let locked = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const db = {
      async $queryRaw(sql: TemplateStringsArray) {
        const text = sql.join('');
        statements.push(text);
        if (text.includes('FOR SHARE')) {
          await gate;
          locked = true;
          return [];
        }
        assert.equal(
          locked,
          true,
          'Eligibility must not read before the lock completes'
        );
        return [];
      },
    } as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>;
    const result = resolvePilotAccount('student-id', db, true);
    await Promise.resolve();
    assert.equal(statements.length, 1);
    assert.equal(statements[0].includes('is_pilot_member'), false);
    release();
    assert.equal(await result, null);
    assert.equal(statements.length, 2);
    assert.equal(statements[1].includes('is_pilot_member'), true);
    assert.equal(statements[1].includes('FOR SHARE'), false);
  });

  it('keeps ordinary request authentication as one current-state query', async () => {
    let count = 0;
    const db = {
      async $queryRaw() {
        count++;
        return [{ role: 'MODERATOR' }];
      },
    } as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>;
    assert.deepEqual(await resolvePilotAccount('student-id', db), {
      role: 'MODERATOR',
    });
    assert.equal(count, 1);
  });
});

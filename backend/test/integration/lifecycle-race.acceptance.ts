import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { createChatRepository } from '../../src/modules/chat/chat.repository.js';
import { createAccountService } from '../../src/modules/account/account.service.js';
import { logger } from '../../src/shared/logger/logger.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('A send blocked behind deactivation rechecks the committed lifecycle state', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.equal(process.env.PILOT_E2E_DISPOSABLE, '1');
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '54322');
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  logger.silent = true;
  const ids = [randomUUID(), randomUUID()].sort();
  const [sender, recipient] = ids;
  const acquired = deferred();
  const release = deferred();
  let deactivation: Promise<unknown> | undefined;
  let sending:
    | ReturnType<ReturnType<typeof createChatRepository>['sendMessage']>
    | undefined;
  let blockerPid = 0;
  try {
    const conversationId = await db.$transaction(async (tx) => {
      const [settings] = await tx.$queryRaw<
        { signups_open: boolean }[]
      >`SELECT signups_open FROM student_private.pilot_settings WHERE singleton FOR UPDATE`;
      await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open=true WHERE singleton`;
      for (const id of ids) {
        const number = `lock${id.replaceAll('-', '').slice(0, 14)}`;
        const email = `${number}@gm.uit.edu.vn`;
        await tx.$executeRaw`INSERT INTO student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
          VALUES(${number},${email},'Synthetic lifecycle race','2000-01-01','Fixture','Fixture','Fixture')`;
        await tx.$executeRaw`INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data)
          VALUES(${id}::uuid,${email},now(),'{"fullname":"Synthetic lifecycle race","birthday":"2000-01-01"}'::jsonb)`;
        await tx.$executeRaw`INSERT INTO student_private.student_identities(student_id,student_number) VALUES(${id}::uuid,${number})`;
        await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id) VALUES(${id}::uuid)`;
      }
      await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open=${settings.signups_open} WHERE singleton`;
      const match = await tx.match.create({
        data: { studentAId: sender, studentBId: recipient },
      });
      return (await tx.conversation.create({ data: { matchId: match.id } })).id;
    });

    const lifecycleDb = new Proxy(db, {
      get(target, property) {
        if (property === '$transaction')
          return async <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
            target.$transaction(
              async (tx) => {
                const [pid] = await tx.$queryRaw<
                  { pid: number }[]
                >`SELECT pg_backend_pid() AS pid`;
                blockerPid = pid.pid;
                const gated = new Proxy(tx, {
                  get(transaction, key) {
                    if (key === '$queryRaw')
                      return async (
                        sql: TemplateStringsArray,
                        ...values: unknown[]
                      ) => {
                        const result = await transaction.$queryRaw(
                          sql,
                          ...values
                        );
                        if (sql.join('').includes('FOR UPDATE OF s')) {
                          acquired.resolve();
                          await release.promise;
                        }
                        return result;
                      };
                    return Reflect.get(transaction, key);
                  },
                });
                return fn(gated);
              },
              { timeout: 15_000 }
            );
        return Reflect.get(target, property);
      },
    });
    deactivation = createAccountService(lifecycleDb, () => {}).deactivate(
      recipient
    );
    await acquired.promise;
    sending = createChatRepository(db).sendMessage(
      sender,
      conversationId,
      'Must never persist after deactivation commits'
    );
    let blocked = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const [state] = await db.$queryRaw<{ blocked: boolean }[]>`SELECT EXISTS(
        SELECT 1 FROM pg_stat_activity WHERE ${blockerPid}::int=ANY(pg_blocking_pids(pid)) AND wait_event_type='Lock') AS blocked`;
      if (state.blocked) {
        blocked = true;
        break;
      }
      await new Promise((done) => setTimeout(done, 20));
    }
    assert.equal(
      blocked,
      true,
      'Sending statement must be waiting behind the lifecycle student lock'
    );
    release.resolve();
    await deactivation;
    assert.equal(
      (await sending).kind,
      'inactive',
      'A stale pre-deactivation snapshot must not authorize a message'
    );
    assert.equal(await db.message.count({ where: { conversationId } }), 0);
  } finally {
    release.resolve();
    await Promise.allSettled(
      [deactivation, sending].filter(
        (pending): pending is Promise<unknown> => pending !== undefined
      )
    );
    await db.$disconnect();
  }
});

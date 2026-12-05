import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MatchStatus, type PrismaClient } from '@prisma/client';
import { processMatchingBatch } from '../src/modules/matching/matching.worker.js';

const pair = {
  actor_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  target_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  attempts: 0,
};

function fixture(existing?: MatchStatus) {
  const steps: string[] = [];
  let notificationFails = false;
  let queued = true;
  const transaction = {
    $queryRaw: async (query: TemplateStringsArray) => {
      const sql = query.join('');
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('DELETE FROM')) return queued ? [pair] : [];
      return [{ eligible: true }];
    },
    block: { findFirst: async () => null },
    interaction: { count: async () => 2 },
    match: {
      findUnique: async () => existing ? { id: 'match-id', status: existing } : null,
      upsert: async () => {
        steps.push('match');
        return { id: 'match-id' };
      },
    },
    conversation: {
      upsert: async () => {
        steps.push('conversation');
        return { id: 'conversation-id' };
      },
    },
    notification: {
      create: async () => {
        steps.push('notification');
        if (notificationFails) throw new Error('Database write failed');
        return { id: 'notification-id' };
      },
    },
  };
  const db = {
    $queryRaw: async () => queued ? [pair] : [],
    $executeRaw: async (query: TemplateStringsArray) => {
      assert.match(query.join(''), /UPDATE student_private\.match_work/);
      steps.push('retry');
    },
    $transaction: async (execute: (tx: typeof transaction) => Promise<string | null>) => {
      steps.push('begin');
      const result = await execute(transaction);
      queued = false;
      steps.push('commit');
      return result;
    },
  } as unknown as PrismaClient;
  return {
    db,
    steps,
    setNotificationFailure(value: boolean) { notificationFails = value; },
  };
}

describe('Durable matching worker', () => {
  it('publishes only after the match, conversation and inbox notification commit', async () => {
    const { db, steps } = fixture();
    await processMatchingBatch(db, (userIds, event) => {
      assert.deepEqual(userIds, [pair.actor_id, pair.target_id]);
      assert.deepEqual(event, {
        name: 'matching.match.created',
        payload: { matchId: 'match-id' },
      });
      steps.push('publish');
    });
    assert.deepEqual(steps, ['begin', 'match', 'conversation', 'notification', 'commit', 'publish']);
  });

  it('retries when notification fails and emits only after the successful attempt', async () => {
    const state = fixture();
    state.setNotificationFailure(true);
    await processMatchingBatch(state.db, () => assert.fail('Rolled back matches must not be announced'));
    assert.deepEqual(state.steps, ['begin', 'match', 'conversation', 'notification', 'retry']);

    state.setNotificationFailure(false);
    await processMatchingBatch(state.db, () => state.steps.push('publish'));
    assert.deepEqual(state.steps.slice(-2), ['commit', 'publish']);
  });

  it('preserves an ongoing match without creating another notification', async () => {
    const { db, steps } = fixture(MatchStatus.DANG_HOAT_DONG);
    await processMatchingBatch(db, () => assert.fail('Ongoing matches must not be announced again'));
    assert.deepEqual(steps, ['begin', 'conversation', 'commit']);
  });
});

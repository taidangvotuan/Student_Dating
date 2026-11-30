import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import type { MatchingEvents } from '../src/shared/events/matching.events.js';
import { createMatchingService } from '../src/modules/matching/matching.service.js';
import {
  createMatchingRepository,
  type MatchingRepository,
} from '../src/modules/matching/matching.repository.js';
import { MatchParamsSchema } from '../src/modules/matching/matching.schemas.js';
import { AppError } from '../src/shared/errors/AppError.js';
import type { RealtimePublisher } from '../src/shared/realtime/realtime.events.js';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const targetId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const matchId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
const conversationId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';

interface LikeTransactionOptions {
  readonly blocked?: boolean;
  readonly reciprocal?: 'THICH' | 'BO_QUA' | null;
  readonly eligibleCount?: number;
  readonly existingMatch?: { status: string } | null;
}

function createLikeClient(options: LikeTransactionOptions = {}) {
  const operations: string[] = [];
  const transaction = {
    $executeRaw: async () => {
      operations.push('lock-pair');
      return 1;
    },
    block: {
      findFirst: async () => {
        operations.push('check-block');
        return options.blocked ? { blockerId: targetId } : null;
      },
    },
    interaction: {
      upsert: async () => {
        operations.push('save-like');
        return {};
      },
      findUnique: async () => {
        operations.push('check-reciprocal');
        const kind = options.reciprocal === undefined ? 'THICH' : options.reciprocal;
        return kind ? { kind } : null;
      },
    },
    student: {
      count: async () => {
        operations.push('check-eligibility');
        return options.eligibleCount ?? 2;
      },
    },
    match: {
      findUnique: async () => {
        operations.push('find-match');
        const existing = options.existingMatch;
        return existing
          ? { id: matchId, status: existing.status, conversation: { id: conversationId, status: 'HOAT_DONG' } }
          : null;
      },
      create: async () => {
        operations.push('create-match');
        return { id: matchId };
      },
      update: async () => {
        operations.push('reactivate-match');
        return { id: matchId };
      },
    },
    conversation: {
      upsert: async () => {
        operations.push('open-conversation');
        return { id: conversationId };
      },
    },
  };
  let transactions = 0;
  const client = {
    $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => {
      transactions += 1;
      return work(transaction);
    },
  } as unknown as PrismaClient;
  return { client, operations, transactions: () => transactions };
}

describe('MatchingRepository.likeAndMatch (M9, SEQ-20, SEQ-21, Constraint-04)', () => {
  it('locks the pair first, then saves the like, and creates match + conversation in one transaction', async () => {
    const { client, operations, transactions } = createLikeClient();

    assert.deepEqual(await createMatchingRepository(client).likeAndMatch(actorId, targetId), {
      kind: 'matched',
      matchId,
      conversationId,
    });
    assert.equal(transactions(), 1);
    assert.deepEqual(operations, [
      'lock-pair',
      'check-block',
      'save-like',
      'check-reciprocal',
      'check-eligibility',
      'find-match',
      'create-match',
      'open-conversation',
    ]);
  });

  it('records a one-way like without creating a match (Constraint-05: no notification)', async () => {
    for (const reciprocal of [null, 'BO_QUA'] as const) {
      const { client, operations } = createLikeClient({ reciprocal });
      assert.deepEqual(await createMatchingRepository(client).likeAndMatch(actorId, targetId), { kind: 'liked' });
      assert.equal(operations.includes('create-match'), false);
    }
  });

  it('does not match when either student is not HOAT_DONG + DA_XAC_THUC (C2)', async () => {
    const { client, operations } = createLikeClient({ eligibleCount: 1 });

    assert.deepEqual(await createMatchingRepository(client).likeAndMatch(actorId, targetId), { kind: 'liked' });
    assert.equal(operations.includes('save-like'), true);
    assert.equal(operations.includes('create-match'), false);
  });

  it('refuses a blocked pair before saving anything', async () => {
    const { client, operations } = createLikeClient({ blocked: true });

    assert.deepEqual(await createMatchingRepository(client).likeAndMatch(actorId, targetId), { kind: 'blocked' });
    assert.deepEqual(operations, ['lock-pair', 'check-block']);
  });

  it('reactivates a cancelled match only after both like again (State-KetNoi)', async () => {
    const { client, operations } = createLikeClient({ existingMatch: { status: 'DA_HUY' } });

    assert.equal((await createMatchingRepository(client).likeAndMatch(actorId, targetId)).kind, 'matched');
    assert.equal(operations.includes('reactivate-match'), true);
    assert.equal(operations.includes('create-match'), false);
  });

  it('reports an existing active match without creating a duplicate event', async () => {
    const { client, operations } = createLikeClient({ existingMatch: { status: 'DA_GHEP_DOI' } });

    assert.deepEqual(await createMatchingRepository(client).likeAndMatch(actorId, targetId), {
      kind: 'already-matched',
      matchId,
      conversationId,
    });
    assert.equal(operations.includes('open-conversation'), false);
  });
});

function createUnmatchClient(options: { found?: boolean; cancelledCount?: number } = {}) {
  const operations: Array<{ name: string; args?: unknown }> = [];
  const transaction = {
    $executeRaw: async () => {
      operations.push({ name: 'lock-pair' });
      return 1;
    },
    match: {
      findFirst: async (args: unknown) => {
        operations.push({ name: 'find-match', args });
        return options.found === false ? null : { id: matchId, studentAId: actorId, studentBId: targetId };
      },
      updateMany: async (args: unknown) => {
        operations.push({ name: 'cancel-match', args });
        return { count: options.cancelledCount ?? 1 };
      },
    },
    conversation: {
      updateMany: async (args: unknown) => {
        operations.push({ name: 'close-conversation', args });
        return { count: 1 };
      },
    },
    interaction: {
      deleteMany: async (args: unknown) => {
        operations.push({ name: 'delete-likes', args });
        return { count: 2 };
      },
    },
  };
  const client = {
    $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) => work(transaction),
  } as unknown as PrismaClient;
  return { client, operations };
}

describe('MatchingRepository.unmatch (M2, SEQ-23, State-KetNoi)', () => {
  it('cancels the match, closes the conversation and deletes both likes', async () => {
    const { client, operations } = createUnmatchClient();

    assert.deepEqual(await createMatchingRepository(client).unmatch(actorId, matchId), {
      kind: 'cancelled',
      matchId,
      otherStudentId: targetId,
    });
    assert.deepEqual(operations.map((operation) => operation.name), [
      'find-match',
      'lock-pair',
      'cancel-match',
      'close-conversation',
      'delete-likes',
    ]);
    assert.deepEqual(operations[0].args, {
      where: { id: matchId, OR: [{ studentAId: actorId }, { studentBId: actorId }] },
      select: { id: true, studentAId: true, studentBId: true },
    });
    assert.deepEqual(operations[2].args, {
      where: { id: matchId, status: { not: 'DA_HUY' } },
      data: { status: 'DA_HUY' },
    });
    assert.deepEqual(operations[3].args, {
      where: { matchId },
      data: { status: 'KHONG_HOAT_DONG' },
    });
  });

  it('hides matches of other students as not-found', async () => {
    const { client, operations } = createUnmatchClient({ found: false });

    assert.deepEqual(await createMatchingRepository(client).unmatch(actorId, matchId), { kind: 'not-found' });
    assert.equal(operations.length, 1);
  });

  it('treats a concurrent second unmatch as already cancelled', async () => {
    const { client, operations } = createUnmatchClient({ cancelledCount: 0 });

    assert.deepEqual(await createMatchingRepository(client).unmatch(actorId, matchId), {
      kind: 'already-cancelled',
    });
    assert.equal(operations.some((operation) => operation.name === 'delete-likes'), false);
  });
});

function repositoryStub(overrides: Partial<MatchingRepository> = {}): MatchingRepository {
  return {
    likeAndMatch: async () => ({ kind: 'liked' }),
    unmatch: async () => ({ kind: 'cancelled', matchId, otherStudentId: targetId }),
    ...overrides,
  };
}

function recordingPublisher(calls: string[]): RealtimePublisher {
  return {
    publishToUsers: (userIds, event) => {
      calls.push(`realtime:${event.name}:${userIds.join(',')}`);
    },
  };
}

describe('MatchingService', () => {
  it('publishes realtime and match-created only when a match was created in this like', async () => {
    const calls: string[] = [];
    const eventBus = new EventBus<MatchingEvents>();
    eventBus.subscribe('matching.match-created', (event) => calls.push(`event:${event.matchId}`));
    const service = createMatchingService(
      repositoryStub({ likeAndMatch: async () => ({ kind: 'matched', matchId, conversationId }) }),
      recordingPublisher(calls),
      eventBus
    );

    assert.deepEqual(await service.processLike(actorId, targetId), {
      matched: true,
      matchId,
      conversationId,
    });
    assert.deepEqual(calls, [
      `realtime:matching.match.created:${actorId},${targetId}`,
      `event:${matchId}`,
    ]);
  });

  it('stays silent for one-way likes and already-matched pairs', async () => {
    const calls: string[] = [];
    const eventBus = new EventBus<MatchingEvents>();
    eventBus.subscribe('matching.match-created', () => calls.push('event'));
    const oneWay = createMatchingService(repositoryStub(), recordingPublisher(calls), eventBus);
    const existing = createMatchingService(
      repositoryStub({ likeAndMatch: async () => ({ kind: 'already-matched', matchId, conversationId }) }),
      recordingPublisher(calls),
      eventBus
    );

    assert.deepEqual(await oneWay.processLike(actorId, targetId), {
      matched: false,
      matchId: null,
      conversationId: null,
    });
    assert.equal((await existing.processLike(actorId, targetId)).matched, true);
    assert.deepEqual(calls, []);
  });

  it('maps a blocked pair to 409 BLOCKED_PAIR', async () => {
    const service = createMatchingService(
      repositoryStub({ likeAndMatch: async () => ({ kind: 'blocked' }) }),
      recordingPublisher([])
    );

    await assert.rejects(
      service.processLike(actorId, targetId),
      (error: unknown) => error instanceof AppError && error.statusCode === 409 && error.code === 'BLOCKED_PAIR'
    );
  });

  it('unmatch announces the cancellation to both participants (SEQ-23, m3)', async () => {
    const calls: string[] = [];
    const eventBus = new EventBus<MatchingEvents>();
    eventBus.subscribe('matching.match-cancelled', (event) =>
      calls.push(`event:${event.matchIds.join(',')}:${event.firstStudentId}:${event.secondStudentId}`)
    );
    const service = createMatchingService(repositoryStub(), recordingPublisher(calls), eventBus);

    assert.deepEqual(await service.unmatch(actorId, matchId), { matchId });
    assert.deepEqual(calls, [
      `realtime:matching.match.cancelled:${actorId},${targetId}`,
      `event:${matchId}:${actorId}:${targetId}`,
    ]);
  });

  for (const [kind, status, code] of [
    ['not-found', 404, 'MATCH_NOT_FOUND'],
    ['already-cancelled', 409, 'MATCH_ALREADY_CANCELLED'],
  ] as const) {
    it(`maps unmatch ${kind} to ${status} ${code} without announcing`, async () => {
      const calls: string[] = [];
      const service = createMatchingService(
        repositoryStub({ unmatch: async () => ({ kind }) }),
        recordingPublisher(calls)
      );

      await assert.rejects(
        service.unmatch(actorId, matchId),
        (error: unknown) => error instanceof AppError && error.statusCode === status && error.code === code
      );
      assert.deepEqual(calls, []);
    });
  }

  it('keeps working when realtime delivery fails', async () => {
    const service = createMatchingService(
      repositoryStub({ likeAndMatch: async () => ({ kind: 'matched', matchId, conversationId }) }),
      {
        publishToUsers: () => {
          throw new Error('socket server down');
        },
      }
    );

    assert.equal((await service.processLike(actorId, targetId)).matched, true);
  });

  it('validates the match id parameter', () => {
    assert.equal(MatchParamsSchema.safeParse({ matchId }).success, true);
    assert.equal(MatchParamsSchema.safeParse({ matchId: 'nope' }).success, false);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { ConversationStatus, InteractionKind, MatchStatus, type PrismaClient } from '@prisma/client';
import { processMatchingBatch } from '../src/modules/matching/matching.worker.js';
import { lockInteractionPair, orderedStudentPair } from '../src/modules/interaction/interaction-pair.js';
import { InteractionTargetParamsSchema } from '../src/modules/interaction/interaction.schemas.js';
import { createInteractionController } from '../src/modules/interaction/interaction.controller.js';
import { createInteractionService } from '../src/modules/interaction/interaction.service.js';
import {
  createInteractionRepository as createPrismaInteractionRepository,
  type InteractionRepository,
} from '../src/modules/interaction/interaction.repository.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { captureInfoLogs } from './helpers/capture-logger.js';
import { LikedProfilesQuerySchema } from '../src/modules/interaction/interaction.schemas.js';
import { buildLikedProfilesQuery, listLikedProfiles } from '../src/modules/interaction/interaction-likes.js';
import type { Prisma } from '@prisma/client';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const targetId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

describe('Outgoing liked profiles', () => {
  it('validates bounded pagination and normalizes the keyset cursor', () => {
    assert.deepEqual(LikedProfilesQuerySchema.parse({}), { limit: 20 });
    assert.equal(LikedProfilesQuerySchema.parse({ cursor: targetId.toUpperCase() }).cursor, targetId);
    for (const query of [{ limit: 0 }, { limit: 51 }, { cursor: 'invalid' }]) {
      assert.equal(LikedProfilesQuerySchema.safeParse(query).success, false);
    }
  });

  it('scopes likes to the viewer and applies public profile and two-way block guards', () => {
    const query = buildLikedProfilesQuery(actorId, 20, targetId);
    assert.match(query.sql, /interaction\.actor_id = \?::uuid/);
    assert.match(query.sql, /interaction\.kind = 'THICH'/);
    assert.match(query.sql, /student_private\.public_profile\(candidate\.student_id\)/);
    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student\.account_status = 'HOAT_DONG'/);
    assert.match(query.sql, /student_private\.is_pilot_member\(candidate\.student_id\)/);
    assert.match(query.sql, /student_private\.is_profile_published\(candidate\.student_id\)/);
    assert.match(query.sql, /student_private\.student_identities[\s\S]*student_private\.student_roster[\s\S]*AS verified/);
    assert.doesNotMatch(query.sql, /true AS verified/);
    assert.match(query.sql, /block\.blocker_id = interaction\.actor_id AND block\.blocked_id = candidate\.student_id/);
    assert.match(query.sql, /block\.blocker_id = candidate\.student_id AND block\.blocked_id = interaction\.actor_id/);
    assert.match(query.sql, /interaction\.target_id > \?::uuid/);
    assert.match(query.sql, /ORDER BY interaction\.target_id ASC/);
    assert.deepEqual(query.values, [actorId, targetId, 21]);
    assert.doesNotMatch(query.sql, /candidate\.(full_name|birth_date|email|phone)/);
    assert.doesNotMatch(query.sql, /likedAt|interaction\.created_at/);
  });

  it('returns a bounded page and a stable cursor without requiring the prior like to remain', async () => {
    const rows = [{ studentId: actorId }, { studentId: targetId }];
    let captured: Prisma.Sql | undefined;
    const db = { $queryRaw: async (query: Prisma.Sql) => { captured = query; return rows; } };
    const result = await listLikedProfiles(actorId, 1, undefined, db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>);
    assert.deepEqual(result, { items: [rows[0]], nextCursor: actorId });
    assert.equal(captured?.values.at(-1), 2);
    const finalPage = await listLikedProfiles(actorId, 2, targetId, db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>);
    assert.deepEqual(finalPage, { items: rows, nextCursor: null });
    assert.match(captured!.sql, /interaction\.target_id > \?::uuid/);
  });

  it('returns an empty list without a cursor when no visible outgoing likes remain', async () => {
    const db = { $queryRaw: async () => [] };
    assert.deepEqual(await listLikedProfiles(actorId, 20, undefined, db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>), { items: [], nextCursor: null });
  });
});

function reconnectFixture() {
  const likes = new Map<string, InteractionKind>([[actorId, InteractionKind.THICH], [targetId, InteractionKind.THICH]]);
  const blockers = new Set<string>();
  let status: MatchStatus = MatchStatus.DA_GHEP_DOI;
  let conversationStatus: ConversationStatus = ConversationStatus.HOAT_DONG;
  let queued = true;
  let notifications = 0;
  let exists = true;
  let beforeBatchReturns: (() => Promise<void>) | undefined;
  let lockTail = Promise.resolve();

  const db = {
    $queryRaw: async () => {
      const work = queued ? [{ actor_id: actorId, target_id: targetId, attempts: 0 }] : [];
      await beforeBatchReturns?.();
      return work;
    },
    $executeRaw: async () => assert.fail('Unexpected matching retry'),
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) => {
      let release: (() => void) | undefined;
      const transaction = {
        $queryRaw: async (query: TemplateStringsArray) => {
          const sql = query.join('');
          if (sql.includes('pg_advisory_xact_lock')) {
            const previous = lockTail;
            lockTail = new Promise<void>((resolve) => { release = resolve; });
            await previous;
            return [];
          }
          if (sql.includes('DELETE FROM student_private.match_work')) {
            const work = queued ? [{ actor_id: actorId }] : [];
            queued = false;
            return work;
          }
          return [{ eligible: true }];
        },
        $executeRaw: async (query: TemplateStringsArray) => {
          queued = query.join('').includes('INSERT INTO');
        },
        profile: { findUnique: async () => ({ studentId: targetId }) },
        block: {
          findFirst: async () => blockers.size ? { blockerId: [...blockers][0] } : null,
          upsert: async ({ create }: { create: { blockerId: string } }) => { blockers.add(create.blockerId); },
          deleteMany: async ({ where }: { where: { blockerId: string; blockedId: string } }) => {
            assert.notEqual(where.blockerId, where.blockedId);
            blockers.delete(where.blockerId);
          },
        },
        interaction: {
          upsert: async ({ create }: { create: { actorId: string; kind: InteractionKind } }) => {
            likes.set(create.actorId, create.kind);
          },
          deleteMany: async ({ where }: { where: { OR: { actorId: string; targetId: string }[] } }) => {
            assert.deepEqual(where.OR, [
              { actorId, targetId }, { actorId: targetId, targetId: actorId },
            ]);
            likes.clear();
          },
          count: async () => [...likes.values()].filter((kind) => kind === InteractionKind.THICH).length,
        },
        match: {
          findUnique: async () => exists ? { id: 'match-id', status } : null,
          updateManyAndReturn: async () => {
            if (status === MatchStatus.DA_HUY) return [];
            status = MatchStatus.DA_HUY;
            return [{ id: 'match-id' }];
          },
          upsert: async () => { status = MatchStatus.DA_GHEP_DOI; return { id: 'match-id' }; },
        },
        conversation: {
          updateMany: async () => { conversationStatus = ConversationStatus.KHONG_HOAT_DONG; },
          upsert: async ({ where }: { where: { matchId: string } }) => {
            assert.equal(where.matchId, 'match-id');
            conversationStatus = ConversationStatus.HOAT_DONG;
            return { id: 'original-conversation-id' };
          },
        },
        notification: {
          create: async ({ data }: { data: { conversationId: string } }) => {
            assert.equal(data.conversationId, 'original-conversation-id');
            notifications++;
            return { id: 'notification-id' };
          },
        },
      };
      try {
        return await operation(transaction);
      } finally {
        release?.();
      }
    },
  } as unknown as PrismaClient;
  return {
    db, repository: createPrismaInteractionRepository(db), likes, blockers,
    get status() { return status; },
    get conversationStatus() { return conversationStatus; },
    get queued() { return queued; },
    get notifications() { return notifications; },
    setExists(value: boolean) { exists = value; },
    beforeBatchReturns(hook: () => Promise<void>) { beforeBatchReturns = hook; },
  };
}

function createInteractionRepositoryStub(
  overrides: Partial<InteractionRepository> = {}
): InteractionRepository {
  return {
    blockPair: async () => [],
    unmatchPair: async () => [],
    unblockPair: async () => {},
    saveInteraction: async () => {},
    ...overrides,
  };
}

describe('InteractionTargetParamsSchema', () => {
  it('accepts a UUID target ID', () => {
    assert.equal(InteractionTargetParamsSchema.safeParse({ targetId }).success, true);
  });

  it('rejects invalid target IDs', () => {
    assert.equal(
      InteractionTargetParamsSchema.safeParse({ targetId: 'not-a-uuid' }).success,
      false
    );
  });

  it('normalizes UUID case so a target cannot bypass pair serialization or self checks', async () => {
    assert.equal(InteractionTargetParamsSchema.parse({ targetId: targetId.toUpperCase() }).targetId, targetId);
    assert.deepEqual(orderedStudentPair(actorId, targetId.toUpperCase()), { studentAId: actorId, studentBId: targetId });
    const lockKeys: unknown[] = [];
    const transaction = { $queryRaw: async (_query: TemplateStringsArray, key: unknown) => { lockKeys.push(key); } };
    await lockInteractionPair(transaction as unknown as Parameters<typeof lockInteractionPair>[0], actorId, targetId);
    await lockInteractionPair(transaction as unknown as Parameters<typeof lockInteractionPair>[0], targetId.toUpperCase(), actorId);
    assert.deepEqual(lockKeys, [actorId + ':' + targetId, actorId + ':' + targetId]);
    const service = createInteractionService(createInteractionRepositoryStub());
    for (const action of [service.like, service.unmatch, service.unblock]) {
      await assert.rejects(action(actorId, actorId.toUpperCase()),
        (error: unknown) => error instanceof AppError && error.statusCode === 422);
    }
  });
});

describe('InteractionRepository', () => {
  it('finds a cancelled match with an uppercase target UUID without changing reconnect likes', async () => {
    const transaction = {
      $queryRaw: async () => [],
      match: {
        findUnique: async (args: unknown) => {
          assert.deepEqual(args, {
            where: { studentAId_studentBId: { studentAId: actorId, studentBId: targetId } },
            select: { status: true },
          });
          return { status: MatchStatus.DA_HUY };
        },
      },
    };
    const repository = createPrismaInteractionRepository({
      $transaction: (operation: (tx: typeof transaction) => Promise<unknown>) => operation(transaction),
    } as unknown as PrismaClient);
    assert.deepEqual(await repository.unmatchPair(actorId, targetId.toUpperCase()), []);
  });

  it('requires two fresh likes after cancellation and reuses the original conversation', async () => {
    const state = reconnectFixture();
    assert.deepEqual(await state.repository.unmatchPair(actorId, targetId), ['match-id']);
    assert.equal(state.likes.size, 0);
    assert.equal(state.queued, false);
    assert.equal(state.status, MatchStatus.DA_HUY);
    assert.equal(state.conversationStatus, ConversationStatus.KHONG_HOAT_DONG);

    await state.repository.saveInteraction(actorId, targetId, InteractionKind.THICH);
    await processMatchingBatch(state.db, () => assert.fail('One new like cannot reconnect'));
    assert.equal(state.status, MatchStatus.DA_HUY);
    assert.equal(state.notifications, 0);

    // Duplicate cancellation and no-op unblock must preserve a fresh reconnect choice.
    assert.deepEqual(await state.repository.unmatchPair(actorId, targetId), []);
    await state.repository.unblockPair(actorId, targetId);
    assert.equal(state.likes.get(actorId), InteractionKind.THICH);

    await state.repository.saveInteraction(targetId, actorId, InteractionKind.THICH);
    let matches = 0;
    await processMatchingBatch(state.db, () => { matches++; });
    assert.equal(state.status, MatchStatus.DA_GHEP_DOI);
    assert.equal(state.conversationStatus, ConversationStatus.HOAT_DONG);
    assert.equal(state.notifications, 1);
    assert.equal(matches, 1);
  });

  it('does not resurrect a match from work selected before unmatch committed', async () => {
    const state = reconnectFixture();
    state.beforeBatchReturns(async () => { await state.repository.unmatchPair(actorId, targetId); });
    await processMatchingBatch(state.db, () => assert.fail('Stale matching work must not reconnect'));
    assert.equal(state.status, MatchStatus.DA_HUY);
    assert.equal(state.notifications, 0);
  });

  it('serializes simultaneous reconnect likes and emits one match notification', async () => {
    const state = reconnectFixture();
    await state.repository.unmatchPair(actorId, targetId);
    await Promise.all([
      state.repository.saveInteraction(actorId, targetId, InteractionKind.THICH),
      state.repository.saveInteraction(targetId, actorId, InteractionKind.THICH),
    ]);
    let published = 0;
    await Promise.all([
      processMatchingBatch(state.db, () => { published++; }),
      processMatchingBatch(state.db, () => { published++; }),
    ]);
    assert.equal(state.status, MatchStatus.DA_GHEP_DOI);
    assert.equal(state.notifications, 1);
    assert.equal(published, 1);
  });

  it('unblocking removes only the caller block and never restores old likes or the match', async () => {
    const state = reconnectFixture();
    await state.repository.blockPair(actorId, targetId);
    state.blockers.add(targetId);
    await state.repository.unblockPair(actorId, targetId);
    assert.deepEqual([...state.blockers], [targetId]);
    await assert.rejects(state.repository.saveInteraction(actorId, targetId, InteractionKind.THICH),
      (error: unknown) => error instanceof AppError && error.statusCode === 409);
    assert.equal(state.likes.size, 0);
    assert.equal(state.status, MatchStatus.DA_HUY);
    assert.equal(state.conversationStatus, ConversationStatus.KHONG_HOAT_DONG);
    await state.repository.unblockPair(targetId, actorId);
    assert.equal(state.likes.size, 0);
    assert.equal(state.queued, false);
    assert.equal(state.status, MatchStatus.DA_HUY);
  });

  it('returns 404 when the participants have never matched', async () => {
    const state = reconnectFixture();
    state.setExists(false);
    await assert.rejects(state.repository.unmatchPair(actorId, targetId),
      (error: unknown) => error instanceof AppError && error.statusCode === 404);
    assert.equal(state.likes.size, 2);
  });

  it('schedules matching in the same transaction as saving a like', async () => {
    const steps: string[] = [];
    let queryNumber = 0;
    const transaction = {
      $queryRaw: async () => (++queryNumber === 1 ? [] : [{ eligible: true }]),
      block: { findFirst: async () => null },
      interaction: { upsert: async () => { steps.push('save'); } },
      $executeRaw: async (sql: TemplateStringsArray) => {
        assert.match(sql.join(''), /INSERT INTO student_private\.match_work/);
        steps.push('enqueue');
      },
    };
    const repository = createPrismaInteractionRepository({
      $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) => {
        steps.push('begin');
        await operation(transaction);
        steps.push('commit');
      },
    } as unknown as PrismaClient);

    await repository.saveInteraction(targetId, actorId, 'THICH');
    assert.deepEqual(steps, ['begin', 'save', 'enqueue', 'commit']);
  });
});

describe('InteractionController', () => {
  it('maps each endpoint to its interaction action using the target ID from the URL', async () => {
    const calls: Array<{ method: string; actorId: string; targetId: string }> = [];
    const responses: unknown[] = [];
    const createAction =
      <T>(method: string, result: T) =>
      async (actorId: string, actionTargetId: string) => {
        calls.push({ method, actorId, targetId: actionTargetId });
        return result;
      };
    const controller = createInteractionController({
      likeInteraction: createAction('like', { action: 'THICH' as const }),
      skipInteraction: createAction('skip', { action: 'BO_QUA' as const, matched: false, matchId: null }),
      blockInteraction: createAction('block', { action: 'CHAN' as const, matched: false, matchId: null }),
      unmatchInteraction: createAction('unmatch', { action: 'HUY_KET_NOI' as const, matched: false, matchId: null }),
      unblockInteraction: createAction('unblock', { action: 'BO_CHAN' as const, matched: false, matchId: null }),
    });
    const req = { params: { targetId }, user: { id: actorId } } as unknown as Request;
    const res = {
      status: () => res,
      json: (body: unknown) => {
        responses.push(body);
        return res;
      },
    } as unknown as Response;
    const next = (error?: unknown) => {
      if (error) {
        throw error;
      }
    };

    await controller.like(req, res, next);
    await controller.skip(req, res, next);
    await controller.block(req, res, next);
    await controller.unmatch(req, res, next);
    await controller.unblock(req, res, next);

    assert.deepEqual(calls, [
      { method: 'like', actorId, targetId },
      { method: 'skip', actorId, targetId },
      { method: 'block', actorId, targetId },
      { method: 'unmatch', actorId, targetId },
      { method: 'unblock', actorId, targetId },
    ]);
    assert.deepEqual(responses[0], {
      status: 'success',
      data: { action: 'THICH' },
    });
  });
});

describe('InteractionService', () => {
  it('announces cancellation only after unmatch commits and does not announce unblocking', async () => {
    const steps: string[] = [];
    const service = createInteractionService(createInteractionRepositoryStub({
      unmatchPair: async () => { steps.push('unmatch-commit'); return ['match-id']; },
      unblockPair: async () => { steps.push('unblock-commit'); },
    }), {
      publishToUsers: (recipients, event) => {
        assert.deepEqual(recipients, [actorId, targetId]);
        assert.deepEqual(event, { name: 'matching.match.cancelled', payload: { matchIds: ['match-id'] } });
        steps.push('publish');
      },
    });

    assert.deepEqual(await service.unmatch(actorId, targetId), {
      action: 'HUY_KET_NOI', matched: false, matchId: null,
    });
    assert.deepEqual(await service.unblock(actorId, targetId), {
      action: 'BO_CHAN', matched: false, matchId: null,
    });
    assert.deepEqual(steps, ['unmatch-commit', 'publish', 'unblock-commit']);
  });

  it('keeps a unilateral reconnect like private', async () => {
    const service = createInteractionService(createInteractionRepositoryStub(), {
      publishToUsers: () => assert.fail('A unilateral like must not notify the other participant'),
    });
    assert.deepEqual(await service.like(actorId, targetId), { action: 'THICH' });
  });

  it('logs likes with the Interaction service source and both participant IDs', async () => {
    const service = createInteractionService(createInteractionRepositoryStub());

    const logs = await captureInfoLogs(async () => {
      await service.like(actorId, targetId);
    });

    assert.deepEqual(logs, [{
      message: '[Interaction Service] Like created success',
      metadata: {
        action: 'interaction.like.created',
        actorId,
        targetId,
      },
    }]);
  });

  it('rejects interacting with the actor profile', async () => {
    let repositoryWasCalled = false;
    const service = createInteractionService(
      createInteractionRepositoryStub({
        saveInteraction: async () => { repositoryWasCalled = true; },
      })
    );

    await assert.rejects(
      () => service.like(actorId, actorId),
      (error: unknown) => error instanceof AppError && error.statusCode === 422
    );
    assert.equal(repositoryWasCalled, false);
  });

  it('waits for repository commit before acknowledging a like', async () => {
    let finish!: () => void;
    const saved = new Promise<void>((resolve) => { finish = resolve; });
    let acknowledged = false;
    const service = createInteractionService(createInteractionRepositoryStub({
      saveInteraction: () => saved,
    }));
    const result = service.like(actorId, targetId).then((value) => {
      acknowledged = true;
      return value;
    });
    await Promise.resolve();
    assert.equal(acknowledged, false);
    finish();
    assert.deepEqual(await result, { action: 'THICH' });
  });

  it('maps unavailable and blocked outcomes to API errors', async () => {
    const unavailableService = createInteractionService(
      createInteractionRepositoryStub({
        saveInteraction: async () => { throw new AppError(404, 'Unavailable'); },
      })
    );
    const blockedService = createInteractionService(
      createInteractionRepositoryStub({ saveInteraction: async () => { throw new AppError(409, 'Blocked'); } })
    );

    await assert.rejects(
      () => unavailableService.skip(actorId, targetId),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
    await assert.rejects(
      () => blockedService.like(actorId, targetId),
      (error: unknown) => error instanceof AppError && error.statusCode === 409
    );
  });

  it('publishes match cancellation after the block transaction', async () => {
    const callOrder: string[] = [];
    const service = createInteractionService(
      createInteractionRepositoryStub({
        blockPair: async () => {
          callOrder.push('commit-block');
          return ['match-id'];
        },
      }),
      {
        publishToUsers: (recipients, event) => {
          assert.deepEqual(recipients, [actorId, targetId]);
          assert.deepEqual(event, {
            name: 'matching.match.cancelled',
            payload: { matchIds: ['match-id'] },
          });
          callOrder.push('publish-cancellation');
        },
      }
    );

    assert.deepEqual(await service.block(actorId, targetId), {
      action: 'CHAN',
      matched: false,
      matchId: null,
    });
    assert.deepEqual(callOrder, ['commit-block', 'publish-cancellation']);
  });
});

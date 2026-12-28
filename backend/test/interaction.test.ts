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
import {
  buildLikedProfilesQuery,
  buildReceivedLikesQuery,
  buildSkippedProfilesQuery,
  listLikedProfiles,
  listReceivedLikes,
  listSkippedProfiles,
} from '../src/modules/interaction/interaction-likes.js';
import type { Prisma } from '@prisma/client';
import { announceHeldLikes, pendingLikeSenders } from '../src/modules/interaction/incoming-like-notices.js';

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
    assert.match(query.sql, /student_private\.is_edu_email[\s\S]*AS verified/);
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

describe('Skipped profiles', () => {
  it('lists only the viewer skips with the same public profile and block guards as likes', () => {
    const query = buildSkippedProfilesQuery(actorId, 20, targetId);
    assert.match(query.sql, /interaction\.actor_id = \?::uuid AND interaction\.kind = 'BO_QUA'/);
    assert.doesNotMatch(query.sql, /'THICH'/);
    assert.match(query.sql, /student_private\.public_profile\(candidate\.student_id\)/);
    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student_private\.is_profile_published\(candidate\.student_id\)/);
    assert.match(query.sql, /block\.blocker_id = candidate\.student_id AND block\.blocked_id = interaction\.actor_id/);
    assert.match(query.sql, /interaction\.target_id > \?::uuid/);
    assert.deepEqual(query.values, [actorId, targetId, 21]);
    assert.doesNotMatch(query.sql, /candidate\.(full_name|birth_date|email|phone)/);
    // Liked profiles keep their own filter.
    assert.match(buildLikedProfilesQuery(actorId, 20).sql, /interaction\.kind = 'THICH'/);
  });

  it('returns a bounded page with a keyset cursor', async () => {
    const rows = [{ studentId: actorId }, { studentId: targetId }];
    const db = { $queryRaw: async () => rows };
    assert.deepEqual(
      await listSkippedProfiles(actorId, 1, undefined, db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>),
      { items: [rows[0]], nextCursor: actorId },
    );
  });
});

describe('Incoming likes', () => {
  it('lists only unanswered first likes from published, unblocked profiles', () => {
    const query = buildReceivedLikesQuery(targetId, 20, actorId);
    assert.match(query.sql, /interaction\.target_id = \?::uuid AND interaction\.kind = 'THICH'/);
    assert.match(query.sql, /public\.profiles candidate ON candidate\.student_id = interaction\.actor_id/);
    assert.match(query.sql, /student_private\.public_profile\(candidate\.student_id\)/);
    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student_private\.is_profile_published\(interaction\.actor_id\)/);
    assert.match(query.sql, /answer\.actor_id = interaction\.target_id AND answer\.target_id = interaction\.actor_id/);
    assert.match(query.sql, /FROM public\.matches match/);
    assert.match(query.sql, /block\.blocker_id = interaction\.target_id AND block\.blocked_id = interaction\.actor_id/);
    assert.match(query.sql, /interaction\.actor_id > \?::uuid/);
    assert.deepEqual(query.values, [targetId, actorId, 21]);
    assert.doesNotMatch(query.sql, /candidate\.(full_name|birth_date|email|phone)/);
  });

  it('returns a bounded page with a keyset cursor', async () => {
    const rows = [{ studentId: actorId }, { studentId: targetId }];
    const db = { $queryRaw: async () => rows };
    assert.deepEqual(
      await listReceivedLikes(targetId, 1, undefined, db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>),
      { items: [rows[0]], nextCursor: actorId },
    );
  });
});

describe('Held likes', () => {
  function heldFixture(held: boolean) {
    const steps: string[] = [];
    const statements: { sql: string; values: unknown[] }[] = [];
    const transaction = {
      $queryRaw: async (query: Prisma.Sql) => {
        assert.match(query.sql, /pg_advisory_xact_lock/);
        assert.deepEqual(query.values, [`held-likes:${targetId}`]);
        steps.push('lock');
        return [];
      },
      $executeRaw: async (query: Prisma.Sql) => {
        statements.push({ sql: query.sql, values: query.values });
        steps.push('insert');
        return 2;
      },
    };
    const db = {
      $queryRaw: async (query: Prisma.Sql) => {
        statements.push({ sql: query.sql, values: query.values });
        steps.push('probe');
        return [{ held }];
      },
      $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) => {
        steps.push('begin');
        const result = await operation(transaction);
        steps.push('commit');
        return result;
      },
    };
    return { db: db as unknown as PrismaClient, steps, statements };
  }

  it('does nothing when no published sender is waiting to be announced', async () => {
    const { db, steps } = heldFixture(false);
    assert.equal(await announceHeldLikes(targetId, db), 0);
    assert.deepEqual(steps, ['probe']);
  });

  it('announces unanswered likes from now-published senders once, under a recipient lock', async () => {
    const { db, steps, statements } = heldFixture(true);
    assert.equal(await announceHeldLikes(targetId, db), 2);
    assert.deepEqual(steps, ['probe', 'begin', 'lock', 'insert', 'commit']);
    const insert = statements[1];
    // The insert checks again after the lock, so a concurrent read cannot double the notice.
    assert.match(insert.sql, /interaction\.target_id = \?::uuid AND interaction\.kind = 'THICH'/);
    assert.match(insert.sql, /student_private\.is_profile_published\(interaction\.actor_id\)/);
    assert.match(insert.sql, /answer\.actor_id = interaction\.target_id AND answer\.target_id = interaction\.actor_id/);
    assert.match(insert.sql, /FROM public\.matches match/);
    assert.match(insert.sql, /FROM public\.blocks block/);
    assert.match(insert.sql, /NOT EXISTS \(SELECT 1 FROM public\.notifications notification/);
    assert.match(insert.sql, /notification\.metadata->>'recipientId' = interaction\.target_id::text/);
    assert.match(insert.sql, /jsonb_build_object\('recipientId'/);
    assert.match(insert.sql, /INSERT INTO public\.notification_recipients/);
    assert.ok(insert.values.every((value) => value === targetId));
  });

  it('finds which listed senders still wait for an answer', async () => {
    let captured: Prisma.Sql | undefined;
    const db = {
      $queryRaw: async (query: Prisma.Sql) => {
        captured = query;
        return [{ actorId: actorId.toUpperCase() }];
      },
    };
    const pending = await pendingLikeSenders(targetId, [actorId], db as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>);
    assert.deepEqual([...pending], [actorId.toLowerCase()]);
    assert.ok(captured);
    assert.match(captured.sql, /interaction\.actor_id = ANY\(\?::uuid\[\]\)/);
    assert.deepEqual(captured.values, [targetId, [actorId]]);

    const untouched = { $queryRaw: async () => assert.fail('No sender, no query') };
    assert.equal((await pendingLikeSenders(targetId, [], untouched as never)).size, 0);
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
          findUnique: async ({ where }: { where: { actorId_targetId: { actorId: string } } }) => {
            const kind = likes.get(where.actorId_targetId.actorId);
            return kind ? { kind } : null;
          },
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
        notificationRecipient: { updateMany: async () => ({ count: 0 }) },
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
    removeSkip: async () => {},
    saveInteraction: async () => ({ likeNotified: false, heldUntilPublished: false }),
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

  function likeFixture(options: {
    previous?: InteractionKind;
    answered?: InteractionKind;
    matched?: boolean;
    published?: boolean;
    announced?: boolean;
  } = {}) {
    const steps: string[] = [];
    const settled: Record<string, unknown>[] = [];
    const transaction = {
      $queryRaw: async (query: TemplateStringsArray) => {
        const sql = query.join('');
        if (sql.includes('AS announced')) {
          assert.match(sql, /student_private\.is_profile_published/);
          assert.match(sql, /notification\.type = 'DUOC_THICH'/);
          // A notice the student deleted still counts, through its metadata.
          assert.match(sql, /notification\.metadata->>'recipientId'/);
          steps.push('check');
          return [{ published: options.published ?? true, announced: options.announced ?? false }];
        }
        return sql.includes('pg_advisory_xact_lock') ? [] : [{ eligible: true }];
      },
      block: { findFirst: async () => null },
      interaction: {
        findUnique: async ({ where }: { where: { actorId_targetId: { actorId: string } } }) => {
          const kind = where.actorId_targetId.actorId === actorId ? options.previous : options.answered;
          return kind ? { kind } : null;
        },
        upsert: async () => { steps.push('save'); },
      },
      match: { findUnique: async () => (options.matched ? { id: 'match-id' } : null) },
      notificationRecipient: {
        updateMany: async (args: Record<string, unknown>) => {
          settled.push(args);
          steps.push('settle');
          return { count: 1 };
        },
      },
      notification: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          assert.equal(data.type, 'DUOC_THICH');
          assert.equal(data.actorId, actorId);
          assert.deepEqual(data.recipients, { create: [{ recipientId: targetId, status: 'CHUA_DOC' }] });
          assert.deepEqual(data.metadata, { recipientId: targetId });
          steps.push('notify');
          return { id: 'notification-id' };
        },
      },
      $executeRaw: async (sql: TemplateStringsArray) => {
        assert.match(sql.join(''), /INSERT INTO student_private\.match_work/);
        steps.push('enqueue');
      },
    };
    const repository = createPrismaInteractionRepository({
      $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) => {
        steps.push('begin');
        const result = await operation(transaction);
        steps.push('commit');
        return result;
      },
    } as unknown as PrismaClient);
    return { repository, steps, settled };
  }

  it('announces a first like and schedules matching in the transaction that saves it', async () => {
    const { repository, steps } = likeFixture();
    assert.deepEqual(await repository.saveInteraction(actorId, targetId, 'THICH'), {
      likeNotified: true, heldUntilPublished: false,
    });
    assert.deepEqual(steps, ['begin', 'save', 'settle', 'enqueue', 'check', 'notify', 'commit']);
  });

  for (const kind of ['THICH', 'BO_QUA'] as const) {
    it(`marks the target's liked-you notice as read when the student answers with ${kind}`, async () => {
      const { repository, steps, settled } = likeFixture({ answered: InteractionKind.THICH });
      await repository.saveInteraction(actorId, targetId, kind);
      assert.ok(steps.indexOf('settle') > steps.indexOf('save'));
      assert.ok(steps.indexOf('settle') < steps.indexOf('commit'));
      assert.equal(settled.length, 1);
      const { where, data } = settled[0] as {
        where: { recipientId: string; status: string; notification: { type: string; actorId: string } };
        data: { status: string; readAt: Date };
      };
      // Only the answering student's unread notice about this target changes.
      assert.equal(where.recipientId, actorId);
      assert.equal(where.status, 'CHUA_DOC');
      assert.deepEqual(where.notification, { type: 'DUOC_THICH', actorId: targetId });
      assert.equal(data.status, 'DA_DOC');
      assert.ok(data.readAt instanceof Date);
    });
  }

  it('does not announce repeated, answered, reconnect, unpublished or already announced likes', async () => {
    const cases = [
      { previous: InteractionKind.THICH },
      { answered: InteractionKind.THICH },
      { answered: InteractionKind.BO_QUA },
      { matched: true },
      { announced: true },
    ];
    for (const options of cases) {
      const { repository, steps } = likeFixture(options);
      assert.deepEqual(await repository.saveInteraction(actorId, targetId, 'THICH'), {
        likeNotified: false, heldUntilPublished: false,
      });
      assert.equal(steps.includes('notify'), false, JSON.stringify(options));
    }
  });

  it('holds a like from an unpublished profile back and says so to its sender only', async () => {
    // The flag depends on the sender alone: it is set even when the target already answered.
    for (const options of [{}, { answered: InteractionKind.BO_QUA }, { previous: InteractionKind.THICH }]) {
      const { repository, steps } = likeFixture({ ...options, published: false });
      assert.deepEqual(await repository.saveInteraction(actorId, targetId, 'THICH'), {
        likeNotified: false, heldUntilPublished: true,
      });
      assert.equal(steps.includes('notify'), false, JSON.stringify(options));
    }
  });

  it('never announces a skip', async () => {
    const { repository, steps } = likeFixture();
    assert.deepEqual(await repository.saveInteraction(actorId, targetId, 'BO_QUA'), {
      likeNotified: false, heldUntilPublished: false,
    });
    assert.deepEqual(steps, ['begin', 'save', 'settle', 'commit']);
  });

  it('undoing a skip deletes only the actor skip of that target, under the pair lock', async () => {
    const steps: string[] = [];
    const deleted: unknown[] = [];
    const transaction = {
      $queryRaw: async (query: TemplateStringsArray) => {
        assert.match(query.join(''), /pg_advisory_xact_lock/);
        steps.push('lock');
        return [];
      },
      interaction: {
        deleteMany: async (args: unknown) => {
          deleted.push(args);
          steps.push('delete');
          return { count: 1 };
        },
      },
    };
    const repository = createPrismaInteractionRepository({
      $transaction: (operation: (tx: typeof transaction) => Promise<unknown>) => operation(transaction),
    } as unknown as PrismaClient);
    await repository.removeSkip(actorId, targetId);
    assert.deepEqual(steps, ['lock', 'delete']);
    assert.deepEqual(deleted, [{ where: { actorId, targetId, kind: InteractionKind.BO_QUA } }]);
  });

  it('withdraws liked-you notifications in both directions when a pair is blocked', async () => {
    const statements: { sql: string; values: unknown[] }[] = [];
    const transaction = {
      $queryRaw: async () => [],
      $executeRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
        statements.push({ sql: query.join('?'), values });
      },
      profile: { findUnique: async () => ({ studentId: targetId }) },
      block: { upsert: async () => {} },
      interaction: { deleteMany: async () => {} },
      match: { updateManyAndReturn: async () => [] },
    };
    const repository = createPrismaInteractionRepository({
      $transaction: (operation: (tx: typeof transaction) => Promise<unknown>) => operation(transaction),
    } as unknown as PrismaClient);
    assert.deepEqual(await repository.blockPair(actorId, targetId), []);
    const withdrawal = statements.find(({ sql }) => sql.includes('DELETE FROM public.notifications'));
    assert.ok(withdrawal);
    assert.match(withdrawal.sql, /notification\.type = 'DUOC_THICH'/);
    assert.match(withdrawal.sql, /notification\.metadata->>'recipientId'/);
    assert.deepEqual(withdrawal.values, [actorId, targetId, targetId, targetId, actorId, actorId]);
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
      likeInteraction: createAction('like', { action: 'THICH' as const, heldUntilPublished: false }),
      skipInteraction: createAction('skip', { action: 'BO_QUA' as const, matched: false, matchId: null }),
      undoSkipInteraction: createAction('undoSkip', { action: 'HUY_BO_QUA' as const, matched: false, matchId: null }),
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
    await controller.undoSkip(req, res, next);
    await controller.block(req, res, next);
    await controller.unmatch(req, res, next);
    await controller.unblock(req, res, next);

    assert.deepEqual(calls, [
      { method: 'like', actorId, targetId },
      { method: 'skip', actorId, targetId },
      { method: 'undoSkip', actorId, targetId },
      { method: 'block', actorId, targetId },
      { method: 'unmatch', actorId, targetId },
      { method: 'unblock', actorId, targetId },
    ]);
    assert.deepEqual(responses[0], {
      status: 'success',
      data: { action: 'THICH', heldUntilPublished: false },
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

  it('acknowledges an undone skip only after it commits, without notifying anyone', async () => {
    const steps: string[] = [];
    const service = createInteractionService(createInteractionRepositoryStub({
      removeSkip: async (actor, target) => {
        assert.deepEqual([actor, target], [actorId, targetId]);
        steps.push('remove-commit');
      },
    }), {
      publishToUsers: () => assert.fail('Undoing a skip must not notify the other participant'),
    });
    assert.deepEqual(await service.undoSkip(actorId, targetId), {
      action: 'HUY_BO_QUA', matched: false, matchId: null,
    });
    assert.deepEqual(steps, ['remove-commit']);
    await assert.rejects(service.undoSkip(actorId, actorId),
      (error: unknown) => error instanceof AppError && error.statusCode === 422);
  });

  it('keeps a like private when the repository did not announce it, such as a reconnect like', async () => {
    const service = createInteractionService(createInteractionRepositoryStub(), {
      publishToUsers: () => assert.fail('An unannounced like must not notify the other participant'),
    });
    assert.deepEqual(await service.like(actorId, targetId), { action: 'THICH', heldUntilPublished: false });
  });

  it('tells the sender when their unpublished profile holds the like back', async () => {
    const service = createInteractionService(createInteractionRepositoryStub({
      saveInteraction: async () => ({ likeNotified: false, heldUntilPublished: true }),
    }), {
      publishToUsers: () => assert.fail('A held like must not notify the other participant'),
    });
    assert.deepEqual(await service.like(actorId, targetId), { action: 'THICH', heldUntilPublished: true });
  });

  it('tells only the liked student about an announced like, after the like commits', async () => {
    const steps: string[] = [];
    const service = createInteractionService(createInteractionRepositoryStub({
      saveInteraction: async () => { steps.push('commit'); return { likeNotified: true, heldUntilPublished: false }; },
    }), {
      publishToUsers: (recipients, event) => {
        assert.deepEqual(recipients, [targetId]);
        assert.deepEqual(event, { name: 'interaction.like.received', payload: {} });
        steps.push('publish');
      },
    });
    assert.deepEqual(await service.like(actorId, targetId), { action: 'THICH', heldUntilPublished: false });
    assert.deepEqual(steps, ['commit', 'publish']);
  });

  it('logs the interaction source and action without exposing either participant', async () => {
    const service = createInteractionService(createInteractionRepositoryStub());

    const logs = await captureInfoLogs(async () => {
      await service.like(actorId, targetId);
    });

    assert.deepEqual(logs, [{
      message: '[Interaction Service] Like created success',
      metadata: { action: 'interaction.like.created' },
    }]);
    const otherLogs = await captureInfoLogs(async () => {
      await service.skip(actorId, targetId);
      await service.undoSkip(actorId, targetId);
      await service.block(actorId, targetId);
      await service.unmatch(actorId, targetId);
      await service.unblock(actorId, targetId);
    });
    assert.equal(otherLogs.length, 5);
    for (const entry of [...logs, ...otherLogs]) {
      assert.deepEqual(Object.keys(entry.metadata), ['action']);
      assert.ok(!JSON.stringify(entry).includes(actorId));
      assert.ok(!JSON.stringify(entry).includes(targetId));
    }
  });

  it('rejects interacting with the actor profile', async () => {
    let repositoryWasCalled = false;
    const service = createInteractionService(
      createInteractionRepositoryStub({
        saveInteraction: async () => {
          repositoryWasCalled = true;
          return { likeNotified: false, heldUntilPublished: false };
        },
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
    const saved = new Promise<{ likeNotified: boolean; heldUntilPublished: boolean }>((resolve) => {
      finish = () => resolve({ likeNotified: false, heldUntilPublished: false });
    });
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
    assert.deepEqual(await result, { action: 'THICH', heldUntilPublished: false });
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

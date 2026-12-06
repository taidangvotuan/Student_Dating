import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { MatchStatus, type PrismaClient } from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { createMatchingController } from '../src/modules/matching/matching.controller.js';
import {
  createMatchingRepository,
  type MatchingRepository,
} from '../src/modules/matching/matching.repository.js';
import { createMatchingService } from '../src/modules/matching/matching.service.js';
import type { MatchingEvents } from '../src/shared/events/matching.events.js';
import type { RealtimePublisher } from '../src/shared/realtime/realtime.events.js';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const targetId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

function createMatchingRepositoryStub(
  overrides: Partial<MatchingRepository> = {}
): MatchingRepository {
  return {
    createLikeAndMatch: async () => ({ kind: 'saved' }),
    cancelMatch: async () => ['match-id'],
    ...overrides,
  };
}

describe('MatchingRepository', () => {
  it('cancels the canonical pair and returns affected match IDs', async () => {
    let updateArgs: unknown;
    const repository = createMatchingRepository({
      match: {
        updateManyAndReturn: async (args: unknown) => {
          updateArgs = args;
          return [{ id: 'match-id' }];
        },
      },
    } as unknown as PrismaClient);

    assert.deepEqual(await repository.cancelMatch(actorId, targetId), ['match-id']);
    assert.deepEqual(updateArgs, {
      where: {
        studentAId: actorId,
        studentBId: targetId,
      },
      data: { status: MatchStatus.DA_HUY },
      select: { id: true },
    });
  });
});

describe('MatchingController', () => {
  it('cancels the match with the authenticated actor and target from the URL', async () => {
    let cancellation: { actorId: string; targetId: string } | undefined;
    let response: unknown;
    const controller = createMatchingController({
      cancelMatch: async (actorId, targetStudentId) => {
        cancellation = { actorId, targetId: targetStudentId };
      },
    });
    const req = { params: { targetId }, user: { id: actorId } } as Request;
    const res = {
      status: () => res,
      json: (body: unknown) => {
        response = body;
        return res;
      },
    } as Response;
    const next: NextFunction = (error) => {
      if (error) throw error;
    };

    await controller.cancelMatch(req, res, next);

    assert.deepEqual(cancellation, { actorId, targetId });
    assert.deepEqual(response, {
      status: 'success',
      data: { action: 'HUY_KET_NOI' },
    });
  });
});

describe('MatchingService', () => {
  it('announces a new match only after the repository transaction succeeds', async () => {
    const calls: string[] = [];
    const matchingEventBus = new EventBus<MatchingEvents>();
    matchingEventBus.subscribe('matching.match-created', () => calls.push('event'));
    const publisher: RealtimePublisher = {
      publishToUsers: (_userIds, event) => calls.push(`realtime:${event.name}`),
    };
    const service = createMatchingService(
      createMatchingRepositoryStub({
        createLikeAndMatch: async () => {
          calls.push('transaction-committed');
          return { kind: 'matched', matchId: 'match-id', announce: true };
        },
      }),
      {
        deactivateConversations: async () => {},
      },
      publisher,
      matchingEventBus
    );

    assert.equal(await service.processLike(actorId, targetId), true);
    assert.deepEqual(calls, [
      'transaction-committed',
      'realtime:matching.match.created',
      'event',
    ]);
  });

  it('does not re-announce a match that was already active', async () => {
    const calls: string[] = [];
    const matchingEventBus = new EventBus<MatchingEvents>();
    matchingEventBus.subscribe('matching.match-created', () => calls.push('event'));
    const service = createMatchingService(
      createMatchingRepositoryStub({
        createLikeAndMatch: async () => ({
          kind: 'matched',
          matchId: 'match-id',
          announce: false,
        }),
      }),
      undefined,
      { publishToUsers: () => calls.push('realtime') },
      matchingEventBus
    );

    assert.equal(await service.processLike(actorId, targetId), true);
    assert.deepEqual(calls, []);
  });

  it('maps a blocked pair to the existing interaction error contract', async () => {
    const service = createMatchingService(
      createMatchingRepositoryStub({
        createLikeAndMatch: async () => ({ kind: 'blocked' }),
      })
    );

    await assert.rejects(
      () => service.processLike(actorId, targetId),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 409 &&
        error.code === 'BLOCKED_PAIR'
    );
  });

  it('cancels matches then deactivates their conversations and publishes cancellation', async () => {
    const calls: string[] = [];
    const matchingEventBus = new EventBus<MatchingEvents>();
    matchingEventBus.subscribe('matching.match-cancelled', () => calls.push('event'));
    const service = createMatchingService(
      createMatchingRepositoryStub({
        cancelMatch: async () => {
          calls.push('cancel');
          return ['match-id'];
        },
      }),
      {
        deactivateConversations: async () => calls.push('deactivate'),
      },
      { publishToUsers: () => calls.push('realtime') },
      matchingEventBus
    );

    await service.cancelMatch(actorId, targetId);

    assert.deepEqual(calls, ['cancel', 'deactivate', 'realtime', 'event']);
  });

  it('propagates repository failures without publishing match events', async () => {
    const failure = new Error('database unavailable');
    let published = false;
    const service = createMatchingService(
      createMatchingRepositoryStub({
        createLikeAndMatch: async () => {
          throw failure;
        },
      }),
      undefined,
      { publishToUsers: () => { published = true; } }
    );

    await assert.rejects(() => service.processLike(actorId, targetId), failure);
    assert.equal(published, false);
  });
});

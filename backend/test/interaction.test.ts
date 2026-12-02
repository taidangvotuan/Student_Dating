import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { InteractionTargetParamsSchema } from '../src/modules/interaction/interaction.schemas.js';
import { createInteractionController } from '../src/modules/interaction/interaction.controller.js';
import { createInteractionService } from '../src/modules/interaction/interaction.service.js';
import {
  createInteractionRepository as createPrismaInteractionRepository,
  type InteractionRepository,
} from '../src/modules/interaction/interaction.repository.js';
import type { MatchingService } from '../src/modules/matching/matching.service.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { captureInfoLogs } from './helpers/capture-logger.js';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const targetId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const matchingStub: Pick<MatchingService, 'processLike' | 'announceMatchesCancelled'> = {
  processLike: async () => false,
  announceMatchesCancelled: () => {},
};

function createInteractionRepositoryStub(
  overrides: Partial<InteractionRepository> = {}
): InteractionRepository {
  return {
    getActionEligibility: async () => ({ actorExists: true, targetIsActive: true }),
    hasBlockBetween: async () => false,
    blockStudent: async () => ({
      kind: 'blocked',
      alreadyBlocked: false,
      cancelledMatchIds: [],
    }),
    saveInteraction: async () => {},
    ...overrides,
  };
}

function createBlockTransaction(options: {
  targetExists?: boolean;
  insertedCount?: number;
  cancelledMatchIds?: string[];
} = {}) {
  const calls: Array<{ operation: string; args: unknown }> = [];
  const transaction = {
    $queryRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({
        operation: 'lock-pair',
        args: { query: [...query], values },
      });
      return [];
    },
    profile: {
      findUnique: async (args: unknown) => {
        calls.push({ operation: 'profile.findUnique', args });
        return options.targetExists === false ? null : { studentId: targetId };
      },
    },
    block: {
      createMany: async (args: unknown) => {
        calls.push({ operation: 'block.createMany', args });
        return { count: options.insertedCount ?? 1 };
      },
    },
    interaction: {
      deleteMany: async (args: unknown) => {
        calls.push({ operation: 'interaction.deleteMany', args });
        return { count: 2 };
      },
    },
    match: {
      updateManyAndReturn: async (args: unknown) => {
        calls.push({ operation: 'match.updateManyAndReturn', args });
        return (options.cancelledMatchIds ?? []).map((id) => ({ id }));
      },
    },
    conversation: {
      updateMany: async (args: unknown) => {
        calls.push({ operation: 'conversation.updateMany', args });
        return { count: 1 };
      },
    },
  };
  let transactionCount = 0;
  const client = {
    $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) => {
      transactionCount += 1;
      return operation(transaction);
    },
  } as unknown as PrismaClient;
  return { client, calls, transactionCount: () => transactionCount };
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
});

describe('InteractionRepository', () => {
  it('loads actor and target eligibility in a single profile query', async () => {
    const profileQueries: unknown[] = [];
    const repository = createPrismaInteractionRepository({
      profile: {
        findMany: async (query: unknown) => {
          profileQueries.push(query);
          return [
            {
              studentId: actorId,
              visibility: 'CON_HOAT_DONG',
              student: { accountStatus: 'HOAT_DONG' },
            },
            {
              studentId: targetId,
              visibility: 'CON_HOAT_DONG',
              student: { accountStatus: 'HOAT_DONG' },
            },
          ];
        },
      },
    } as unknown as PrismaClient);

    assert.deepEqual(await repository.getActionEligibility(actorId, targetId), {
      actorExists: true,
      targetIsActive: true,
    });
    assert.equal(profileQueries.length, 1);
  });

  it('blocks, deletes both likes, cancels the match, and closes the conversation in one transaction (C7, SEQ-24)', async () => {
    const { client, calls, transactionCount } = createBlockTransaction({
      cancelledMatchIds: ['match-id'],
    });
    const repository = createPrismaInteractionRepository(client);

    assert.deepEqual(await repository.blockStudent(actorId, targetId), {
      kind: 'blocked',
      alreadyBlocked: false,
      cancelledMatchIds: ['match-id'],
    });
    assert.equal(transactionCount(), 1);
    assert.deepEqual(calls.map((call) => call.operation), [
      'lock-pair',
      'profile.findUnique',
      'block.createMany',
      'interaction.deleteMany',
      'match.updateManyAndReturn',
      'conversation.updateMany',
    ]);
    // C7: chỉ cần hồ sơ đích tồn tại; không lọc theo visibility hay account_status.
    assert.deepEqual(calls[1].args, {
      where: { studentId: targetId },
      select: { studentId: true },
    });
    assert.deepEqual(calls[3].args, {
      where: {
        OR: [
          { actorId, targetId },
          { actorId: targetId, targetId: actorId },
        ],
      },
    });
    assert.deepEqual(calls[4].args, {
      where: { studentAId: actorId, studentBId: targetId, status: { not: 'DA_HUY' } },
      data: { status: 'DA_HUY' },
      select: { id: true },
    });
    assert.deepEqual(calls[5].args, {
      where: { matchId: { in: ['match-id'] } },
      data: { status: 'KHONG_HOAT_DONG' },
    });
  });

  it('reports an existing block and skips conversation updates when no match is active (m4)', async () => {
    const { client, calls } = createBlockTransaction({ insertedCount: 0 });
    const repository = createPrismaInteractionRepository(client);

    assert.deepEqual(await repository.blockStudent(actorId, targetId), {
      kind: 'blocked',
      alreadyBlocked: true,
      cancelledMatchIds: [],
    });
    assert.equal(
      calls.some((call) => call.operation === 'conversation.updateMany'),
      false
    );
  });

  it('returns target-not-found without writing when the target profile does not exist', async () => {
    const { client, calls } = createBlockTransaction({ targetExists: false });
    const repository = createPrismaInteractionRepository(client);

    assert.deepEqual(await repository.blockStudent(actorId, targetId), {
      kind: 'target-not-found',
    });
    assert.deepEqual(calls.map((call) => call.operation), ['lock-pair', 'profile.findUnique']);
  });

  it('uses the canonical pair key when locking a block in reverse participant order', async () => {
    const { client, calls } = createBlockTransaction();
    const repository = createPrismaInteractionRepository(client);

    await repository.blockStudent(targetId, actorId);

    assert.deepEqual(calls[0]?.args, {
      query: [
        'SELECT pg_advisory_xact_lock(hashtextextended(',
        ', 0))',
      ],
      values: [`${actorId}:${targetId}`],
    });
  });
});

describe('InteractionController', () => {
  it('maps each endpoint to its interaction action using the target ID from the URL', async () => {
    const calls: Array<{ method: string; actorId: string; targetId: string }> = [];
    const responses: unknown[] = [];
    const createAction =
      (method: string, action: string) =>
      async (actorId: string, actionTargetId: string) => {
        calls.push({ method, actorId, targetId: actionTargetId });
        return { action };
      };
    const controller = createInteractionController({
      likeInteraction: createAction('like', 'THICH'),
      skipInteraction: createAction('skip', 'BO_QUA'),
      blockInteraction: createAction('block', 'CHAN'),
    });
    const req = { params: { targetId }, user: { id: actorId } } as Request;
    const res = {
      status: () => res,
      json: (body: unknown) => {
        responses.push(body);
        return res;
      },
    } as Response;
    const next = (error?: unknown) => {
      if (error) {
        throw error;
      }
    };

    await controller.like(req, res, next);
    await controller.skip(req, res, next);
    await controller.block(req, res, next);

    assert.deepEqual(calls, [
      { method: 'like', actorId, targetId },
      { method: 'skip', actorId, targetId },
      { method: 'block', actorId, targetId },
    ]);
    assert.deepEqual(responses[0], {
      status: 'success',
      data: { action: 'THICH' },
    });
  });
});

describe('InteractionService', () => {
  it('logs likes with the Interaction service source and both participant IDs', async () => {
    const service = createInteractionService(createInteractionRepositoryStub(), matchingStub);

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
        getActionEligibility: async () => {
          repositoryWasCalled = true;
          return { actorExists: true, targetIsActive: true };
        },
      }),
      matchingStub
    );

    await assert.rejects(
      () => service.like(actorId, actorId),
      (error: unknown) => error instanceof AppError && error.statusCode === 422
    );
    assert.equal(repositoryWasCalled, false);
  });

  it('awaits matching before returning the unchanged like response', async () => {
    const calls: string[] = [];
    const service = createInteractionService(
      createInteractionRepositoryStub({
        getActionEligibility: async () => {
          calls.push('validate-profiles');
          return { actorExists: true, targetIsActive: true };
        },
      }),
      {
        ...matchingStub,
        processLike: async (actualActorId, actualTargetId) => {
          calls.push(`process-like:${actualActorId}:${actualTargetId}`);
          return true;
        },
      }
    );

    assert.deepEqual(await service.like(actorId, targetId), { action: 'THICH' });
    assert.deepEqual(calls, [
      'validate-profiles',
      `process-like:${actorId}:${targetId}`,
    ]);
  });

  it('maps unavailable and blocked outcomes to API errors', async () => {
    const unavailableService = createInteractionService(
      createInteractionRepositoryStub({
        getActionEligibility: async () => ({ actorExists: true, targetIsActive: false }),
      }),
      matchingStub
    );
    const blockedService = createInteractionService(
      createInteractionRepositoryStub(),
      {
        ...matchingStub,
        processLike: async () => {
          throw new AppError(409, 'blocked', 'BLOCKED_PAIR');
        },
      }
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

  it('blocks in one repository call, then announces cancelled matches after commit (C7, SEQ-24)', async () => {
    const callOrder: string[] = [];
    const service = createInteractionService(
      createInteractionRepositoryStub({
        getActionEligibility: async () => {
          throw new Error('Blocking must not require an active, visible target (C7).');
        },
        blockStudent: async (blockerId, blockedId) => {
          callOrder.push(`block:${blockerId}:${blockedId}`);
          return { kind: 'blocked', alreadyBlocked: false, cancelledMatchIds: ['match-id'] };
        },
      }),
      {
        ...matchingStub,
        announceMatchesCancelled: (first, second, matchIds) => {
          callOrder.push(`announce:${first}:${second}:${matchIds.join(',')}`);
        },
      }
    );

    assert.deepEqual(await service.block(actorId, targetId), {
      action: 'CHAN',
      alreadyBlocked: false,
      matched: false,
      matchId: null,
    });
    assert.deepEqual(callOrder, [
      `block:${actorId}:${targetId}`,
      `announce:${actorId}:${targetId}:match-id`,
    ]);
  });

  it('does not announce anything when no match was cancelled and reports an existing block', async () => {
    let announced = false;
    const service = createInteractionService(
      createInteractionRepositoryStub({
        blockStudent: async () => ({ kind: 'blocked', alreadyBlocked: true, cancelledMatchIds: [] }),
      }),
      {
        ...matchingStub,
        announceMatchesCancelled: () => {
          announced = true;
        },
      }
    );

    const result = await service.block(actorId, targetId);
    assert.equal(result.alreadyBlocked, true);
    assert.equal(announced, false);
  });

  it('rejects blocking yourself and a missing target', async () => {
    let repositoryCalled = false;
    const selfService = createInteractionService(
      createInteractionRepositoryStub({
        blockStudent: async () => {
          repositoryCalled = true;
          return { kind: 'blocked', alreadyBlocked: false, cancelledMatchIds: [] };
        },
      }),
      matchingStub
    );
    const missingService = createInteractionService(
      createInteractionRepositoryStub({
        blockStudent: async () => ({ kind: 'target-not-found' }),
      }),
      matchingStub
    );

    await assert.rejects(
      () => selfService.block(actorId, actorId),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 422 && error.code === 'SELF_INTERACTION'
    );
    assert.equal(repositoryCalled, false);
    await assert.rejects(
      () => missingService.block(actorId, targetId),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 404 && error.code === 'TARGET_NOT_FOUND'
    );
  });
});

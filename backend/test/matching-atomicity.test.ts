import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  type PrismaClient,
} from '@prisma/client';
import { createMatchingRepository } from '../src/modules/matching/matching.repository.js';

const firstStudentId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const secondStudentId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

function createTransactionClient(options: {
  blocked?: boolean;
  reciprocalLike?: boolean;
  eligibleCount?: number;
  existingMatch?: { id: string; status: MatchStatus } | null;
  conversationFailure?: Error;
} = {}) {
  const calls: Array<{ operation: string; args?: unknown }> = [];
  const transaction = {
    $queryRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ operation: 'lock-pair', args: { query: [...query], values } });
      return [];
    },
    block: {
      findFirst: async () => {
        calls.push({ operation: 'check-block' });
        return options.blocked ? { blockerId: firstStudentId } : null;
      },
    },
    interaction: {
      upsert: async (args: unknown) => {
        calls.push({ operation: 'save-like', args });
        return {};
      },
      findUnique: async (args: unknown) => {
        calls.push({ operation: 'check-reciprocal-like', args });
        return options.reciprocalLike
          ? { kind: InteractionKind.THICH }
          : null;
      },
    },
    student: {
      count: async (args: unknown) => {
        calls.push({ operation: 'check-eligibility', args });
        return options.eligibleCount ?? 2;
      },
    },
    match: {
      findUnique: async (args: unknown) => {
        calls.push({ operation: 'find-match', args });
        return options.existingMatch ?? null;
      },
      upsert: async (args: unknown) => {
        calls.push({ operation: 'upsert-match', args });
        return { id: options.existingMatch?.id ?? 'match-id' };
      },
    },
    conversation: {
      upsert: async (args: unknown) => {
        calls.push({ operation: 'upsert-conversation', args });
        if (options.conversationFailure) throw options.conversationFailure;
        return { id: 'conversation-id' };
      },
    },
  };
  const client = {
    $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) =>
      operation(transaction),
  } as unknown as PrismaClient;

  return { client, calls };
}

describe('MatchingRepository atomic like processing', () => {
  it('creates the like, match, and active conversation in one transaction for reciprocal eligible likes', async () => {
    const { client, calls } = createTransactionClient({ reciprocalLike: true });
    const repository = createMatchingRepository(client);

    const result = await repository.createLikeAndMatch(firstStudentId, secondStudentId);

    assert.deepEqual(result, {
      kind: 'matched',
      matchId: 'match-id',
      announce: true,
    });
    assert.deepEqual(calls.map(({ operation }) => operation), [
      'lock-pair',
      'check-block',
      'save-like',
      'check-reciprocal-like',
      'check-eligibility',
      'find-match',
      'upsert-match',
      'upsert-conversation',
    ]);
    assert.deepEqual(calls[0]?.args, {
      query: [
        'SELECT pg_advisory_xact_lock(hashtextextended(',
        ', 0))',
      ],
      values: [`${firstStudentId}:${secondStudentId}`],
    });
    assert.deepEqual(calls[6]?.args, {
      where: {
        studentAId_studentBId: {
          studentAId: firstStudentId,
          studentBId: secondStudentId,
        },
      },
      create: {
        studentAId: firstStudentId,
        studentBId: secondStudentId,
      },
      update: { status: MatchStatus.DA_GHEP_DOI },
      select: { id: true },
    });
    assert.deepEqual(calls[7]?.args, {
      where: { matchId: 'match-id' },
      create: { matchId: 'match-id' },
      update: { status: ConversationStatus.HOAT_DONG },
    });
  });

  it('checks a block before writing the like', async () => {
    const { client, calls } = createTransactionClient({ blocked: true });
    const repository = createMatchingRepository(client);

    assert.deepEqual(
      await repository.createLikeAndMatch(firstStudentId, secondStudentId),
      { kind: 'blocked' }
    );
    assert.deepEqual(calls.map(({ operation }) => operation), [
      'lock-pair',
      'check-block',
    ]);
  });

  it('keeps a one-sided like without creating a match', async () => {
    const { client, calls } = createTransactionClient({ reciprocalLike: false });
    const repository = createMatchingRepository(client);

    assert.deepEqual(
      await repository.createLikeAndMatch(firstStudentId, secondStudentId),
      { kind: 'saved' }
    );
    assert.equal(calls.some(({ operation }) => operation === 'upsert-match'), false);
  });

  it('does not create a match unless both students are active and verified', async () => {
    const { client, calls } = createTransactionClient({
      reciprocalLike: true,
      eligibleCount: 1,
    });
    const repository = createMatchingRepository(client);

    assert.deepEqual(
      await repository.createLikeAndMatch(firstStudentId, secondStudentId),
      { kind: 'ineligible' }
    );
    assert.equal(calls.some(({ operation }) => operation === 'upsert-match'), false);
  });

  it('does not re-announce an already active match', async () => {
    const { client } = createTransactionClient({
      reciprocalLike: true,
      existingMatch: { id: 'existing-match', status: MatchStatus.DA_GHEP_DOI },
    });
    const repository = createMatchingRepository(client);

    assert.deepEqual(
      await repository.createLikeAndMatch(firstStudentId, secondStudentId),
      { kind: 'matched', matchId: 'existing-match', announce: false }
    );
  });

  it('announces a cancelled match when it is reactivated', async () => {
    const { client } = createTransactionClient({
      reciprocalLike: true,
      existingMatch: { id: 'existing-match', status: MatchStatus.DA_HUY },
    });
    const repository = createMatchingRepository(client);

    assert.deepEqual(
      await repository.createLikeAndMatch(firstStudentId, secondStudentId),
      { kind: 'matched', matchId: 'existing-match', announce: true }
    );
  });

  it('propagates conversation failures so the database transaction can roll back', async () => {
    const failure = new Error('conversation write failed');
    const { client } = createTransactionClient({
      reciprocalLike: true,
      conversationFailure: failure,
    });
    const repository = createMatchingRepository(client);

    await assert.rejects(
      () => repository.createLikeAndMatch(firstStudentId, secondStudentId),
      failure
    );
  });
});

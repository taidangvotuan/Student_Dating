import {
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { findBlockBetween, lockEligiblePilotPair, lockInteractionPair, orderedStudentPair } from './interaction-pair.js';

export interface InteractionRepository {
  saveInteraction(actorId: string, targetId: string, kind: InteractionKind): Promise<void>;
  blockPair(actorId: string, targetId: string): Promise<readonly string[]>;
  unmatchPair(actorId: string, targetId: string): Promise<readonly string[]>;
  unblockPair(actorId: string, targetId: string): Promise<void>;
}

export function createInteractionRepository(client: PrismaClient = prisma): InteractionRepository {
  async function cancelPair(
    transaction: Prisma.TransactionClient,
    actorId: string,
    targetId: string
  ): Promise<readonly string[]> {
    const pair = orderedStudentPair(actorId, targetId);
    await transaction.interaction.deleteMany({
      where: {
        OR: [
          { actorId, targetId },
          { actorId: targetId, targetId: actorId },
        ],
      },
    });
    await transaction.$executeRaw`
      DELETE FROM student_private.match_work
      WHERE actor_id = ${pair.studentAId}::uuid AND target_id = ${pair.studentBId}::uuid
    `;
    const matches = await transaction.match.updateManyAndReturn({
      where: { ...pair, status: { not: MatchStatus.DA_HUY } },
      data: { status: MatchStatus.DA_HUY },
      select: { id: true },
    });
    const matchIds = matches.map((match) => match.id);
    if (matchIds.length > 0) {
      await transaction.conversation.updateMany({
        where: { matchId: { in: matchIds } },
        data: { status: ConversationStatus.KHONG_HOAT_DONG },
      });
    }
    return matchIds;
  }

  return {
    async saveInteraction(actorId, targetId, kind) {
      const pair = orderedStudentPair(actorId, targetId);
      await client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        if (!(await lockEligiblePilotPair(transaction, actorId, targetId, actorId))) {
          throw new AppError(404, 'Target profile not found or unavailable.');
        }
        if (await findBlockBetween(transaction, actorId, targetId)) {
          throw new AppError(409, 'Interaction is not allowed because one profile has blocked the other.');
        }

        await transaction.interaction.upsert({
          where: { actorId_targetId: { actorId, targetId } },
          create: { actorId, targetId, kind },
          update: { kind },
        });

        if (kind === InteractionKind.THICH) {
          await transaction.$executeRaw`
            INSERT INTO student_private.match_work (actor_id, target_id)
            VALUES (${pair.studentAId}::uuid, ${pair.studentBId}::uuid)
            ON CONFLICT (actor_id, target_id) DO NOTHING
          `;
        }
      });
    },

    async blockPair(actorId, targetId) {
      return client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        const target = await transaction.profile.findUnique({
          where: { studentId: targetId },
          select: { studentId: true },
        });
        if (!target) throw new AppError(404, 'Target profile not found or unavailable.');

        await transaction.block.upsert({
          where: { blockerId_blockedId: { blockerId: actorId, blockedId: targetId } },
          create: { blockerId: actorId, blockedId: targetId },
          update: {},
        });
        return cancelPair(transaction, actorId, targetId);
      });
    },

    async unmatchPair(actorId, targetId) {
      const pair = orderedStudentPair(actorId, targetId);
      return client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        const match = await transaction.match.findUnique({
          where: { studentAId_studentBId: pair },
          select: { status: true },
        });
        if (!match) throw new AppError(404, 'Match not found.');
        // Retrying a completed cancellation must not erase subsequent reconnect likes.
        if (match.status === MatchStatus.DA_HUY) return [];
        return cancelPair(transaction, actorId, targetId);
      });
    },

    async unblockPair(actorId, targetId) {
      await client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        await transaction.block.deleteMany({
          where: { blockerId: actorId, blockedId: targetId },
        });
      });
    },
  };
}

export const interactionRepository = createInteractionRepository();

import {
  AccountStatus,
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  VerificationStatus,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { lockStudentPair } from '../../shared/database/lock-student-pair.js';

export type CreateLikeAndMatchResult =
  | { readonly kind: 'blocked' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'ineligible' }
  | {
      readonly kind: 'matched';
      readonly matchId: string;
      readonly announce: boolean;
    };

export interface MatchingRepository {
  createLikeAndMatch(
    actorId: string,
    targetId: string
  ): Promise<CreateLikeAndMatchResult>;
  cancelMatch(firstStudentId: string, secondStudentId: string): Promise<readonly string[]>;
}

function orderedPair(firstStudentId: string, secondStudentId: string) {
  const [studentAId, studentBId] = [firstStudentId, secondStudentId].sort();
  return { studentAId, studentBId };
}

export function createMatchingRepository(client: PrismaClient = prisma): MatchingRepository {
  return {
    async createLikeAndMatch(actorId, targetId) {
      if (actorId === targetId) {
        return { kind: 'ineligible' };
      }

      return client.$transaction(async (transaction) => {
        await lockStudentPair(transaction, actorId, targetId);

        const block = await transaction.block.findFirst({
          where: {
            OR: [
              { blockerId: actorId, blockedId: targetId },
              { blockerId: targetId, blockedId: actorId },
            ],
          },
          select: { blockerId: true },
        });
        if (block) return { kind: 'blocked' } as const;

        await transaction.interaction.upsert({
          where: { actorId_targetId: { actorId, targetId } },
          create: { actorId, targetId, kind: InteractionKind.THICH },
          update: { kind: InteractionKind.THICH },
        });

        const reciprocalLike = await transaction.interaction.findUnique({
          where: { actorId_targetId: { actorId: targetId, targetId: actorId } },
          select: { kind: true },
        });
        if (reciprocalLike?.kind !== InteractionKind.THICH) {
          return { kind: 'saved' } as const;
        }

        const eligibleCount = await transaction.student.count({
          where: {
            id: { in: [actorId, targetId] },
            accountStatus: AccountStatus.HOAT_DONG,
            verification: { is: { status: VerificationStatus.DA_XAC_THUC } },
          },
        });
        if (eligibleCount !== 2) {
          return { kind: 'ineligible' } as const;
        }

        const pair = orderedPair(actorId, targetId);
        const existingMatch = await transaction.match.findUnique({
          where: { studentAId_studentBId: pair },
          select: { id: true, status: true },
        });
        const match = await transaction.match.upsert({
          where: { studentAId_studentBId: pair },
          create: pair,
          update: { status: MatchStatus.DA_GHEP_DOI },
          select: { id: true },
        });

        await transaction.conversation.upsert({
          where: { matchId: match.id },
          create: { matchId: match.id },
          update: { status: ConversationStatus.HOAT_DONG },
        });

        return {
          kind: 'matched',
          matchId: match.id,
          announce:
            existingMatch === null || existingMatch.status === MatchStatus.DA_HUY,
        } as const;
      });
    },

    async cancelMatch(firstStudentId, secondStudentId) {
      const matches = await client.match.updateManyAndReturn({
        where: orderedPair(firstStudentId, secondStudentId),
        data: { status: MatchStatus.DA_HUY },
        select: { id: true },
      });
      return matches.map((match) => match.id);
    },
  };
}

export const matchingRepository = createMatchingRepository();

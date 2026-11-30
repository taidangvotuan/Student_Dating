import {
  AccountStatus,
  InteractionKind,
  MatchStatus,
  VerificationStatus,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';

export interface MatchingRepository {
  /**
   * C2 / Constraint-02 / SEQ-21: cả hai phải HOAT_DONG và đã được duyệt thẻ SV (DA_XAC_THUC).
   */
  areEligibleForMatching(firstStudentId: string, secondStudentId: string): Promise<boolean>;
  hasBlockBetween(firstStudentId: string, secondStudentId: string): Promise<boolean>;
  hasReciprocalLike(firstStudentId: string, secondStudentId: string): Promise<boolean>;
  createOrReactivateMatch(firstStudentId: string, secondStudentId: string): Promise<string>;
  cancelMatch(firstStudentId: string, secondStudentId: string): Promise<readonly string[]>;
}

function orderedPair(firstStudentId: string, secondStudentId: string) {
  const [studentAId, studentBId] = [firstStudentId, secondStudentId].sort();
  return { studentAId, studentBId };
}

export function createMatchingRepository(client: PrismaClient = prisma): MatchingRepository {
  return {
    async areEligibleForMatching(firstStudentId, secondStudentId) {
      const eligibleCount = await client.student.count({
        where: {
          id: { in: [firstStudentId, secondStudentId] },
          accountStatus: AccountStatus.HOAT_DONG,
          verification: { is: { status: VerificationStatus.DA_XAC_THUC } },
        },
      });
      return firstStudentId !== secondStudentId && eligibleCount === 2;
    },

    async hasBlockBetween(firstStudentId, secondStudentId) {
      const block = await client.block.findFirst({
        where: {
          OR: [
            { blockerId: firstStudentId, blockedId: secondStudentId },
            { blockerId: secondStudentId, blockedId: firstStudentId },
          ],
        },
        select: { blockerId: true },
      });
      return block !== null;
    },

    async hasReciprocalLike(firstStudentId, secondStudentId) {
      const interaction = await client.interaction.findUnique({
        where: {
          actorId_targetId: {
            actorId: secondStudentId,
            targetId: firstStudentId,
          },
        },
        select: { kind: true },
      });
      return interaction?.kind === InteractionKind.THICH;
    },

    async createOrReactivateMatch(firstStudentId, secondStudentId) {
      const match = await client.match.upsert({
        where: { studentAId_studentBId: orderedPair(firstStudentId, secondStudentId) },
        create: { ...orderedPair(firstStudentId, secondStudentId) },
        update: { status: MatchStatus.DA_GHEP_DOI },
        select: { id: true },
      });
      return match.id;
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

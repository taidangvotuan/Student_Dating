import {
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { lockStudentPair } from '../../shared/database/lock-student-pair.js';

export type BlockResult =
  | { readonly kind: 'target-not-found' }
  | {
      readonly kind: 'blocked';
      readonly alreadyBlocked: boolean;
      readonly cancelledMatchIds: readonly string[];
    };

export interface InteractionRepository {
  getActionEligibility(
    actorId: string,
    targetId: string
  ): Promise<{ actorExists: boolean; targetIsActive: boolean }>;
  hasBlockBetween(firstStudentId: string, secondStudentId: string): Promise<boolean>;
  /**
   * C7 / SEQ-24: chặn + xóa lượt thích hai chiều + hủy match + đóng hội thoại trong một
   * transaction. Chỉ yêu cầu hồ sơ đích tồn tại (kể cả BI_AN, BI_KHOA, tài khoản bị khóa).
   */
  blockStudent(blockerId: string, blockedId: string): Promise<BlockResult>;
  saveInteraction(actorId: string, targetId: string, kind: InteractionKind): Promise<void>;
}

export function createInteractionRepository(
  client: PrismaClient = prisma
): InteractionRepository {
  return {
    async getActionEligibility(actorId, targetId) {
      const profiles = await client.profile.findMany({
        where: { studentId: { in: [actorId, targetId] } },
        select: {
          studentId: true,
          visibility: true,
          student: { select: { accountStatus: true } },
        },
      });
      const actorProfile = profiles.find((profile) => profile.studentId === actorId);
      const targetProfile = profiles.find((profile) => profile.studentId === targetId);

      return {
        actorExists: actorProfile !== undefined,
        targetIsActive:
          targetProfile?.visibility === 'CON_HOAT_DONG' &&
          targetProfile.student.accountStatus === 'HOAT_DONG',
      };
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

    async blockStudent(blockerId, blockedId) {
      return client.$transaction(async (transaction) => {
        await lockStudentPair(transaction, blockerId, blockedId);

        const target = await transaction.profile.findUnique({
          where: { studentId: blockedId },
          select: { studentId: true },
        });
        if (!target) return { kind: 'target-not-found' } as const;

        // skipDuplicates giữ thao tác idempotent khi hai request chặn chạy đồng thời (m4).
        const inserted = await transaction.block.createMany({
          data: [{ blockerId, blockedId }],
          skipDuplicates: true,
        });

        await transaction.interaction.deleteMany({
          where: {
            OR: [
              { actorId: blockerId, targetId: blockedId },
              { actorId: blockedId, targetId: blockerId },
            ],
          },
        });

        const [studentAId, studentBId] = [blockerId, blockedId].sort();
        const cancelledMatches = await transaction.match.updateManyAndReturn({
          where: { studentAId, studentBId, status: { not: MatchStatus.DA_HUY } },
          data: { status: MatchStatus.DA_HUY },
          select: { id: true },
        });
        const cancelledMatchIds = cancelledMatches.map((match) => match.id);

        if (cancelledMatchIds.length > 0) {
          await transaction.conversation.updateMany({
            where: { matchId: { in: cancelledMatchIds } },
            data: { status: ConversationStatus.KHONG_HOAT_DONG },
          });
        }

        return {
          kind: 'blocked',
          alreadyBlocked: inserted.count === 0,
          cancelledMatchIds,
        } as const;
      });
    },

    async saveInteraction(actorId, targetId, kind) {
      await client.interaction.upsert({
        where: { actorId_targetId: { actorId, targetId } },
        create: { actorId, targetId, kind },
        update: { kind },
      });
    },
  };
}

export const interactionRepository = createInteractionRepository();

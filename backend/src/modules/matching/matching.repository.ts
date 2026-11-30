import {
  AccountStatus,
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  VerificationStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';

export type LikeResult =
  | { readonly kind: 'blocked' }
  | { readonly kind: 'liked' }
  | { readonly kind: 'already-matched'; readonly matchId: string; readonly conversationId: string }
  | { readonly kind: 'matched'; readonly matchId: string; readonly conversationId: string };

export type UnmatchResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'already-cancelled' }
  | { readonly kind: 'cancelled'; readonly matchId: string; readonly otherStudentId: string };

export interface MatchingRepository {
  /**
   * M9 / SEQ-20, SEQ-21 / Constraint-04: lưu lượt thích, kiểm tra thích hai chiều, tạo hoặc
   * kích hoạt lại match và hội thoại trong một transaction. Advisory lock theo cặp tuần tự
   * hóa hai lượt thích đồng thời nên không bỏ sót match.
   */
  likeAndMatch(actorId: string, targetId: string): Promise<LikeResult>;
  /** M2 / SEQ-23 / State-KetNoi: hủy match, đóng hội thoại, xóa lượt thích hai chiều. */
  unmatch(studentId: string, matchId: string): Promise<UnmatchResult>;
}

export function orderedPair(firstStudentId: string, secondStudentId: string) {
  const [studentAId, studentBId] = [firstStudentId, secondStudentId].sort();
  return { studentAId, studentBId };
}

async function lockPair(
  transaction: Prisma.TransactionClient,
  firstStudentId: string,
  secondStudentId: string
): Promise<void> {
  const { studentAId, studentBId } = orderedPair(firstStudentId, secondStudentId);
  await transaction.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`match:${studentAId}:${studentBId}`}, 0))
  `;
}

/** C2 / Constraint-02: chỉ ghép đôi khi cả hai HOAT_DONG và DA_XAC_THUC. */
async function bothEligible(
  transaction: Prisma.TransactionClient,
  firstStudentId: string,
  secondStudentId: string
): Promise<boolean> {
  const eligible = await transaction.student.count({
    where: {
      id: { in: [firstStudentId, secondStudentId] },
      accountStatus: AccountStatus.HOAT_DONG,
      verification: { is: { status: VerificationStatus.DA_XAC_THUC } },
    },
  });
  return firstStudentId !== secondStudentId && eligible === 2;
}

export function createMatchingRepository(client: PrismaClient = prisma): MatchingRepository {
  return {
    async likeAndMatch(actorId, targetId) {
      return client.$transaction(async (transaction) => {
        await lockPair(transaction, actorId, targetId);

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

        const reciprocal = await transaction.interaction.findUnique({
          where: { actorId_targetId: { actorId: targetId, targetId: actorId } },
          select: { kind: true },
        });
        if (reciprocal?.kind !== InteractionKind.THICH) return { kind: 'liked' } as const;
        if (!(await bothEligible(transaction, actorId, targetId))) return { kind: 'liked' } as const;

        const pair = orderedPair(actorId, targetId);
        const existing = await transaction.match.findUnique({
          where: { studentAId_studentBId: pair },
          select: { id: true, status: true, conversation: { select: { id: true, status: true } } },
        });

        if (existing && existing.status !== MatchStatus.DA_HUY && existing.conversation) {
          return {
            kind: 'already-matched',
            matchId: existing.id,
            conversationId: existing.conversation.id,
          } as const;
        }

        // State-KetNoi: DA_HUY → DA_GHEP_DOI chỉ khi cả hai thích lại (lượt thích cũ đã bị
        // xóa khi hủy ghép đôi/chặn).
        const match = existing
          ? await transaction.match.update({
              where: { id: existing.id },
              data: { status: MatchStatus.DA_GHEP_DOI },
              select: { id: true },
            })
          : await transaction.match.create({ data: pair, select: { id: true } });

        const conversation = await transaction.conversation.upsert({
          where: { matchId: match.id },
          create: { matchId: match.id },
          update: { status: ConversationStatus.HOAT_DONG },
          select: { id: true },
        });

        return { kind: 'matched', matchId: match.id, conversationId: conversation.id } as const;
      });
    },

    async unmatch(studentId, matchId) {
      return client.$transaction(async (transaction) => {
        const match = await transaction.match.findFirst({
          where: { id: matchId, OR: [{ studentAId: studentId }, { studentBId: studentId }] },
          select: { id: true, studentAId: true, studentBId: true },
        });
        if (!match) return { kind: 'not-found' } as const;

        await lockPair(transaction, match.studentAId, match.studentBId);

        // Cập nhật có điều kiện: hai lần hủy đồng thời chỉ một lần có hiệu lực.
        const cancelled = await transaction.match.updateMany({
          where: { id: match.id, status: { not: MatchStatus.DA_HUY } },
          data: { status: MatchStatus.DA_HUY },
        });
        if (cancelled.count === 0) return { kind: 'already-cancelled' } as const;

        await transaction.conversation.updateMany({
          where: { matchId: match.id },
          data: { status: ConversationStatus.KHONG_HOAT_DONG },
        });
        await transaction.interaction.deleteMany({
          where: {
            OR: [
              { actorId: match.studentAId, targetId: match.studentBId },
              { actorId: match.studentBId, targetId: match.studentAId },
            ],
          },
        });

        return {
          kind: 'cancelled',
          matchId: match.id,
          otherStudentId: match.studentAId === studentId ? match.studentBId : match.studentAId,
        } as const;
      });
    },
  };
}

export const matchingRepository = createMatchingRepository();

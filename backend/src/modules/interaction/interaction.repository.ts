import {
  ConversationStatus,
  InteractionKind,
  MatchStatus,
  NotificationStatus,
  NotificationType,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { createNotificationRepository } from '../notification/notification.repository.js';
import { findBlockBetween, lockEligiblePilotPair, lockInteractionPair, orderedStudentPair } from './interaction-pair.js';

export interface SaveInteractionResult {
  /** True when the target received a new "liked you" notification in this transaction. */
  readonly likeNotified: boolean;
}

export interface InteractionRepository {
  saveInteraction(actorId: string, targetId: string, kind: InteractionKind): Promise<SaveInteractionResult>;
  blockPair(actorId: string, targetId: string): Promise<readonly string[]>;
  unmatchPair(actorId: string, targetId: string): Promise<readonly string[]>;
  unblockPair(actorId: string, targetId: string): Promise<void>;
  /** Withdraws the actor's skip of the target. A like is never removed here. */
  removeSkip(actorId: string, targetId: string): Promise<void>;
}

export function createInteractionRepository(client: PrismaClient = prisma): InteractionRepository {
  /**
   * Only a first, unanswered like is announced. Reconnect likes after a cancelled match stay
   * private, and a like from a profile that is not published never reveals its sender.
   */
  async function shouldAnnounceLike(
    transaction: Prisma.TransactionClient,
    actorId: string,
    targetId: string,
    previousKind: InteractionKind | undefined
  ): Promise<boolean> {
    if (previousKind === InteractionKind.THICH) return false;
    const answered = await transaction.interaction.findUnique({
      where: { actorId_targetId: { actorId: targetId, targetId: actorId } },
      select: { kind: true },
    });
    if (answered) return false;
    const match = await transaction.match.findUnique({
      where: { studentAId_studentBId: orderedStudentPair(actorId, targetId) },
      select: { id: true },
    });
    if (match) return false;
    const [row] = await transaction.$queryRaw<{ announce: boolean }[]>`
      SELECT student_private.is_profile_published(${actorId}::uuid) AND NOT EXISTS (
        SELECT 1 FROM public.notifications notification
        JOIN public.notification_recipients recipient ON recipient.notification_id = notification.id
        WHERE notification.type = 'DUOC_THICH' AND notification.actor_id = ${actorId}::uuid
          AND recipient.recipient_id = ${targetId}::uuid
      ) AS announce
    `;
    return row?.announce === true;
  }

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
    // A withdrawn like must no longer reveal its sender in the other student's inbox.
    await transaction.$executeRaw`
      DELETE FROM public.notifications notification
      WHERE notification.type = 'DUOC_THICH'
        AND ((notification.actor_id = ${actorId}::uuid AND EXISTS (
            SELECT 1 FROM public.notification_recipients recipient
            WHERE recipient.notification_id = notification.id AND recipient.recipient_id = ${targetId}::uuid))
          OR (notification.actor_id = ${targetId}::uuid AND EXISTS (
            SELECT 1 FROM public.notification_recipients recipient
            WHERE recipient.notification_id = notification.id AND recipient.recipient_id = ${actorId}::uuid)))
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
      return client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        if (!(await lockEligiblePilotPair(transaction, actorId, targetId, actorId))) {
          throw new AppError(404, 'Target profile not found or unavailable.');
        }
        if (await findBlockBetween(transaction, actorId, targetId)) {
          throw new AppError(409, 'Interaction is not allowed because one profile has blocked the other.');
        }

        const previous = kind === InteractionKind.THICH
          ? await transaction.interaction.findUnique({
            where: { actorId_targetId: { actorId, targetId } },
            select: { kind: true },
          })
          : null;
        await transaction.interaction.upsert({
          where: { actorId_targetId: { actorId, targetId } },
          create: { actorId, targetId, kind },
          update: { kind },
        });
        // Liking back or skipping answers "X liked you", so that notice is
        // settled. Otherwise a mutual like would leave it unread beside the
        // match notification.
        await transaction.notificationRecipient.updateMany({
          where: {
            recipientId: actorId,
            status: NotificationStatus.CHUA_DOC,
            notification: { type: NotificationType.DUOC_THICH, actorId: targetId },
          },
          data: { status: NotificationStatus.DA_DOC, readAt: new Date() },
        });

        if (kind === InteractionKind.THICH) {
          await transaction.$executeRaw`
            INSERT INTO student_private.match_work (actor_id, target_id)
            VALUES (${pair.studentAId}::uuid, ${pair.studentBId}::uuid)
            ON CONFLICT (actor_id, target_id) DO NOTHING
          `;
          if (await shouldAnnounceLike(transaction, actorId, targetId, previous?.kind)) {
            await createNotificationRepository(transaction).createNotification({
              type: NotificationType.DUOC_THICH,
              actorId,
              recipientIds: [targetId],
            });
            return { likeNotified: true };
          }
        }
        return { likeNotified: false };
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

    async removeSkip(actorId, targetId) {
      await client.$transaction(async (transaction) => {
        await lockInteractionPair(transaction, actorId, targetId);
        // The target returns to Discovery, and an unanswered like from them returns to "Thích bạn".
        await transaction.interaction.deleteMany({
          where: { actorId, targetId, kind: InteractionKind.BO_QUA },
        });
      });
    },
  };
}

export const interactionRepository = createInteractionRepository();

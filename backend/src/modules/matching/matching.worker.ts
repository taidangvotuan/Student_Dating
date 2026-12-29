import { ConversationStatus, InteractionKind, NotificationType, type PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { logger } from '../../shared/logger/logger.js';
import { publishRealtimeEvent } from '../../shared/realtime/realtime.publisher.js';
import { findBlockBetween, lockEligiblePilotPair, lockInteractionPair } from '../interaction/interaction-pair.js';
import { Match, StudentPair } from './match.domain.js';
import { createNotificationRepository } from '../notification/notification.repository.js';

interface MatchWork {
  readonly actor_id: string;
  readonly target_id: string;
  readonly attempts: number;
}

async function processPair(
  db: PrismaClient,
  work: MatchWork
) {
  const pair = new StudentPair(work.actor_id, work.target_id);
  const { studentAId, studentBId } = pair;
  return db.$transaction(async (transaction) => {
    await lockInteractionPair(transaction, studentAId, studentBId);
    const [queued] = await transaction.$queryRaw<Pick<MatchWork, 'actor_id'>[]>`
      DELETE FROM student_private.match_work
      WHERE actor_id = ${studentAId}::uuid AND target_id = ${studentBId}::uuid
        AND available_at <= CURRENT_TIMESTAMP
      RETURNING actor_id
    `;
    if (!queued) return null;

    if (!(await lockEligiblePilotPair(transaction, studentAId, studentBId))) return null;
    const blocked = Boolean(await findBlockBetween(transaction, studentAId, studentBId));
    const likes = blocked ? 0 : await transaction.interaction.count({
      where: {
        kind: InteractionKind.THICH,
        OR: [
          { actorId: studentAId, targetId: studentBId },
          { actorId: studentBId, targetId: studentAId },
        ],
      },
    });
    const where = { studentAId_studentBId: pair.toKey() };
    const existing = likes === 2 ? await transaction.match.findUnique({
      where,
      select: { id: true, status: true },
    }) : null;
    const candidate = new Match(existing?.id ?? null, pair, existing?.status);
    const changed = candidate.establishOrRestore(likes === 2, blocked);
    if (!candidate.isActiveForMessaging()) return null;

    const match = changed ? await transaction.match.upsert({
      where,
      create: { ...pair.toKey(), status: candidate.status },
      update: { status: candidate.status },
      select: { id: true },
    }) : existing;
    if (!match) return null;
    const conversation = await transaction.conversation.upsert({
      where: { matchId: match.id },
      create: { matchId: match.id },
      update: { status: ConversationStatus.HOAT_DONG },
      select: { id: true },
    });

    if (!changed) return null;
    await createNotificationRepository(transaction).createNotification({
      type: NotificationType.GHEP_DOI,
      matchId: match.id,
      conversationId: conversation.id,
      recipientIds: [studentAId, studentBId],
    });
    return match.id;
  });
}

export async function processMatchingBatch(
  db: PrismaClient = prisma,
  publish: typeof publishRealtimeEvent = publishRealtimeEvent
): Promise<void> {
  const work = await db.$queryRaw<MatchWork[]>`
    SELECT actor_id, target_id, attempts FROM student_private.match_work
    WHERE available_at <= CURRENT_TIMESTAMP
    ORDER BY available_at, actor_id, target_id
    LIMIT 26
  `;
  if (work.length > 25) {
    logger.warn('[Matching Worker] More matching work is waiting', { action: 'matching.work.backlog' });
  }
  for (const pair of work.slice(0, 25)) {
    let matchId: string | null;
    try {
      matchId = await processPair(db, pair);
    } catch {
      await db.$executeRaw`
        UPDATE student_private.match_work
        SET attempts = attempts + 1,
            available_at = CURRENT_TIMESTAMP + make_interval(secs => LEAST(60, 2 ^ LEAST(attempts + 1, 6)))
        WHERE actor_id = ${pair.actor_id}::uuid AND target_id = ${pair.target_id}::uuid
      `;
      logger.error('[Matching Worker] Pair processing failed and will retry', {
        action: 'matching.work.retry',
        attempts: pair.attempts + 1,
      });
      continue;
    }

    if (matchId) {
      logger.info('[Matching Worker] Match created', { action: 'matching.match.created' });
      try {
        publish([pair.actor_id, pair.target_id], {
          name: 'matching.match.created',
          payload: { matchId },
        });
      } catch {
        logger.error('[Matching Worker] Realtime match delivery failed');
      }
    }
  }
}

export function startMatchingWorker(): () => void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void processMatchingBatch()
      .catch(() => logger.error('[Matching Worker] Could not process work', { action: 'matching.work.failed' }))
      .finally(() => { running = false; });
  };
  const timer = setInterval(run, 1_000);
  timer.unref();
  run();
  return () => clearInterval(timer);
}

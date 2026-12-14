import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { logger } from '../../shared/logger/logger.js';
import { getAiModerationService } from './ai-moderation.service.js';

export async function processPendingAiRevisions(
  db: PrismaClient = prisma,
  evaluate: (revisionId: string) => Promise<unknown> = (revisionId) =>
    getAiModerationService().evaluateRevision(revisionId),
  batchSize = 5
): Promise<number> {
  const candidates = await db.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM student_private.profile_revisions
    WHERE status = 'PENDING'
      AND ai_status = 'PENDING'
      AND assigned_to IS NULL
      AND (ai_next_retry_at IS NULL OR ai_next_retry_at <= now())
    ORDER BY created_at ASC
    LIMIT ${batchSize}
  `;

  let processed = 0;
  for (const row of candidates) {
    try {
      await evaluate(row.id);
      processed++;
    } catch (error) {
      logger.error('[AI Moderation Worker] Unexpected error evaluating revision', {
        action: 'ai_moderation.worker.error',
        revisionId: row.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return processed;
}

export function startAiModerationWorker(intervalMs = 5_000): () => void {
  // Resolve the provider now so a configuration error stops startup cleanly.
  getAiModerationService();
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await processPendingAiRevisions();
    } catch (error) {
      logger.error('[AI Moderation Worker] Tick failed', {
        action: 'ai_moderation.worker.tick_failed',
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref();
  void tick();

  return () => clearInterval(timer);
}

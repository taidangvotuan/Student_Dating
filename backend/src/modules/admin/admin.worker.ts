import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { logger } from '../../shared/logger/logger.js';

// Each account is locked before revoking sanctions. A concurrent new sanction must
// take the same lock, so expiration cannot restore an account that was just banned.
export async function expireSuspensions(db: PrismaClient = prisma): Promise<number> {
  return db.$transaction(async (tx) => {
    const accounts = await tx.$queryRaw<
      { id: string }[]
    >`SELECT s.id FROM public.students s WHERE EXISTS(SELECT 1 FROM student_private.account_sanctions a WHERE a.student_id=s.id AND a.action='SUSPEND' AND a.revoked_at IS NULL AND a.ends_at<=now()) ORDER BY s.id FOR UPDATE OF s SKIP LOCKED LIMIT 100`;
    let restored = 0;
    for (const account of accounts) {
      await tx.$executeRaw`UPDATE student_private.account_sanctions SET revoked_at=now() WHERE student_id=${account.id}::uuid AND action='SUSPEND' AND revoked_at IS NULL AND ends_at<=now()`;
      const changed =
        await tx.$executeRaw`UPDATE public.students s SET account_status='HOAT_DONG',updated_at=now() WHERE s.id=${account.id}::uuid AND s.account_status='TAM_KHOA' AND NOT EXISTS(SELECT 1 FROM student_private.account_sanctions a WHERE a.student_id=s.id AND a.revoked_at IS NULL AND (a.action='BAN' OR (a.action='SUSPEND' AND a.ends_at>now())))`;
      if (changed) {
        restored++;
        await tx.$executeRaw`INSERT INTO student_private.audit_events(subject_id,action,details) VALUES(${account.id}::uuid,'SUSPENSION_EXPIRED','{"source":"worker"}'::jsonb)`;
      }
    }
    return restored;
  });
}
export function startModerationWorker(intervalMs = 30_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await expireSuspensions();
    } catch {
      logger.error('Suspension expiry failed.', { action: 'moderation.expiry.failed' });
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

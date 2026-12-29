import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';

export function createUserRepository(db: Pick<PrismaClient, '$queryRaw'> = prisma) {
  return {
    async operations() {
      const [counts] = await db.$queryRaw<Array<{
        pendingMatches: number;
        retryingMatches: number;
        overdueReports: number;
      }>>`
        SELECT
          (SELECT count(*)::int FROM student_private.match_work) AS "pendingMatches",
          (SELECT count(*)::int FROM student_private.match_work WHERE attempts > 0) AS "retryingMatches",
          (
            SELECT count(*)::int
            FROM public.reports AS report
            WHERE report.created_at < now() - interval '24 hours'
              AND NOT EXISTS (
                SELECT 1 FROM public.report_histories AS history WHERE history.report_id = report.id
              )
          ) AS "overdueReports"
      `;
      return counts;
    },
  };
}

export const userRepository = createUserRepository();

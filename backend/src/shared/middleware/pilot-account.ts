import type { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../database/prisma.js';

export async function resolvePilotAccount(
  studentId: string,
  db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma,
  lockAccount = false
): Promise<{ readonly role: UserRole } | null> {
  if (lockAccount) {
    // Acquire the lifecycle lock before taking the eligibility query's snapshot.
    // Deactivation changes account_controls, not the students tuple; checking it in
    // a SELECT that waits on this lock can otherwise retain pre-deactivation data.
    await db.$queryRaw`SELECT id FROM public.students WHERE id=${studentId}::uuid FOR SHARE`;
  }
  const [account] = await db.$queryRaw<{ role: UserRole }[]>`
    SELECT COALESCE(assignment.role::text, 'USER') AS role
    FROM public.students AS student
    LEFT JOIN public.user_roles AS assignment ON assignment.user_id = student.id
    WHERE student.id = ${studentId}::uuid
      AND student.account_status = 'HOAT_DONG'
      AND student_private.is_pilot_member(student.id)
  `;
  return account ?? null;
}

import type { Prisma } from "@prisma/client";

export function orderedStudentPair(
  firstStudentId: string,
  secondStudentId: string,
) {
  const [studentAId, studentBId] = [
    firstStudentId.toLowerCase(),
    secondStudentId.toLowerCase(),
  ].sort();
  return { studentAId, studentBId };
}

export async function lockInteractionPair(
  transaction: Prisma.TransactionClient,
  firstStudentId: string,
  secondStudentId: string,
): Promise<void> {
  const { studentAId, studentBId } = orderedStudentPair(
    firstStudentId,
    secondStudentId,
  );
  await transaction.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${studentAId + ":" + studentBId}, 0))::text
  `;
}

export function findBlockBetween(
  db: Pick<Prisma.TransactionClient, "block">,
  firstStudentId: string,
  secondStudentId: string,
) {
  return db.block.findFirst({
    where: {
      OR: [
        { blockerId: firstStudentId, blockedId: secondStudentId },
        { blockerId: secondStudentId, blockedId: firstStudentId },
      ],
    },
    select: { blockerId: true },
  });
}

export async function lockEligiblePilotPair(
  transaction: Prisma.TransactionClient,
  firstStudentId: string,
  secondStudentId: string,
  visibleExceptId: string | null = null,
): Promise<boolean> {
  // Acquire locks before evaluating functions that read account/profile tables.
  // A SELECT that waits for a lock still has its original statement snapshot.
  await transaction.$queryRaw`
    SELECT id FROM public.students
    WHERE id IN (${firstStudentId}::uuid, ${secondStudentId}::uuid)
    ORDER BY id FOR SHARE
  `;
  const [result] = await transaction.$queryRaw<{ eligible: boolean }[]>`
    SELECT count(*) = 2 AS eligible
    FROM (
      SELECT student.id
      FROM public.students AS student
      JOIN public.profiles AS profile ON profile.student_id = student.id
      WHERE student.id IN (${firstStudentId}::uuid, ${secondStudentId}::uuid)
        AND student.account_status = 'HOAT_DONG'
        AND student_private.is_pilot_member(student.id)
        AND (student.id = ${visibleExceptId}::uuid OR (profile.visibility = 'CON_HOAT_DONG' AND student_private.is_profile_published(student.id)))
      ORDER BY student.id
    ) AS locked_students
  `;
  return result?.eligible === true;
}

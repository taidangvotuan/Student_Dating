import type { Prisma } from '@prisma/client';

export async function lockStudentPair(
  transaction: Prisma.TransactionClient,
  firstStudentId: string,
  secondStudentId: string
): Promise<void> {
  const pairKey = [firstStudentId, secondStudentId].sort().join(':');
  await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))`;
}

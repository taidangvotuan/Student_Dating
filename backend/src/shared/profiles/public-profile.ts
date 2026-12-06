import { prisma } from '../../database/prisma.js';
import type { Prisma } from '@prisma/client';
export interface PublicProfile {
  fullName: string;
  age: number | null;
  gender: string | null;
  faculty: string | null;
  cohort: string | null;
  bio: string | null;
  connectionGoal: string | null;
  avatarAssetId: string | null;
  interests: readonly { id: string; name: string }[];
}
export async function getPublicProfile(
  studentId: string,
  db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma
): Promise<PublicProfile | null> {
  const [row] = await db.$queryRaw<
    { profile: PublicProfile | null }[]
  >`SELECT student_private.public_profile(${studentId}::uuid) AS profile`;
  return row?.profile ?? null;
}

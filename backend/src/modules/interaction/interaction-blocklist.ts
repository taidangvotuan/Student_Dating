import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/AppError.js";

export async function listBlockedUsers(
  studentId: string,
  limit: number,
  cursor?: string,
  db: Prisma.TransactionClient = prisma,
) {
  const position = cursor
    ? await db.block.findUnique({
        where: {
          blockerId_blockedId: { blockerId: studentId, blockedId: cursor },
        },
        select: { createdAt: true },
      })
    : null;
  if (cursor && !position) throw new AppError(422, "Invalid blocklist cursor.");
  const rows = await db.$queryRaw<
    { id: string; fullName: string; blockedAt: Date }[]
  >(Prisma.sql`
    SELECT b.blocked_id::text AS id, coalesce(student_private.public_profile(b.blocked_id)->>'fullName', 'Sinh viên UIT') AS "fullName", b.created_at AS "blockedAt"
    FROM public.blocks b WHERE b.blocker_id = ${studentId}::uuid
      ${position ? Prisma.sql`AND (b.created_at, b.blocked_id) < (${position.createdAt}, ${cursor}::uuid)` : Prisma.empty}
    ORDER BY b.created_at DESC, b.blocked_id DESC LIMIT ${limit + 1}
  `);
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items, nextCursor: more ? items.at(-1)!.id : null };
}

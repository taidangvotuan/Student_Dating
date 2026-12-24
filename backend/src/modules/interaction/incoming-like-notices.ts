import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * An incoming like (`interaction`, kind THICH) that still waits for the target's answer, as
 * the "Thích bạn" list shows it: its sender is published, the target has not answered, the
 * pair never matched (reconnect likes after a cancelled match stay private) and neither
 * student blocked the other.
 */
export const PENDING_INCOMING_LIKE_SQL = Prisma.sql`student_private.is_profile_published(interaction.actor_id)
      AND NOT EXISTS (SELECT 1 FROM public.interactions answer
        WHERE answer.actor_id = interaction.target_id AND answer.target_id = interaction.actor_id)
      AND NOT EXISTS (SELECT 1 FROM public.matches match WHERE
        (match.student_a_id = interaction.actor_id AND match.student_b_id = interaction.target_id) OR
        (match.student_a_id = interaction.target_id AND match.student_b_id = interaction.actor_id))
      AND NOT EXISTS (SELECT 1 FROM public.blocks block WHERE
        (block.blocker_id = interaction.actor_id AND block.blocked_id = interaction.target_id) OR
        (block.blocker_id = interaction.target_id AND block.blocked_id = interaction.actor_id))`;

/**
 * The target already got a "liked you" notice for this like. The recipient is also kept in
 * the notice's metadata, so a notice the student deleted is not sent again.
 */
const ANNOUNCED_SQL = Prisma.sql`EXISTS (SELECT 1 FROM public.notifications notification
      WHERE notification.type = 'DUOC_THICH' AND notification.actor_id = interaction.actor_id
        AND (notification.metadata->>'recipientId' = interaction.target_id::text OR EXISTS (
          SELECT 1 FROM public.notification_recipients recipient
          WHERE recipient.notification_id = notification.id AND recipient.recipient_id = interaction.target_id)))`;

function heldLikes(recipientId: string): Prisma.Sql {
  return Prisma.sql`FROM public.interactions interaction
    WHERE interaction.target_id = ${recipientId}::uuid AND interaction.kind = 'THICH'
      AND ${PENDING_INCOMING_LIKE_SQL} AND NOT ${ANNOUNCED_SQL}`;
}

/**
 * A like sent before its sender's profile was published stays private. Once that profile is
 * published, the like is announced the next time the target reads the inbox. Returns how many
 * notices were created.
 */
export async function announceHeldLikes(recipientId: string, db: Db = prisma): Promise<number> {
  const [probe] = await db.$queryRaw<{ held: boolean }[]>(
    Prisma.sql`SELECT EXISTS (SELECT 1 ${heldLikes(recipientId)}) AS held`,
  );
  if (!probe?.held) return 0;
  const announce = async (transaction: Prisma.TransactionClient) => {
    // Two inbox reads at once must not announce the same like twice.
    await transaction.$queryRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`held-likes:${recipientId}`}, 0))::text`,
    );
    return transaction.$executeRaw(Prisma.sql`
      WITH held AS (SELECT interaction.actor_id ${heldLikes(recipientId)}),
      created AS (
        INSERT INTO public.notifications (type, actor_id, metadata)
        SELECT 'DUOC_THICH'::public.notification_type, held.actor_id,
          jsonb_build_object('recipientId', ${recipientId}::uuid::text)
        FROM held
        RETURNING id
      )
      INSERT INTO public.notification_recipients (notification_id, recipient_id, status)
      SELECT created.id, ${recipientId}::uuid, 'CHUA_DOC'::public.notification_status FROM created
    `);
  };
  // `prisma` is a lazy proxy, so test for the method rather than with `in`.
  const client = db as PrismaClient;
  return typeof client.$transaction === 'function'
    ? client.$transaction(announce)
    : announce(db as Prisma.TransactionClient);
}

/** The senders, among `actorIds`, whose like to the recipient still waits for an answer. */
export async function pendingLikeSenders(
  recipientId: string,
  actorIds: readonly string[],
  db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma,
): Promise<Set<string>> {
  if (actorIds.length === 0) return new Set();
  const rows = await db.$queryRaw<{ actorId: string }[]>(Prisma.sql`
    SELECT interaction.actor_id::text AS "actorId" FROM public.interactions interaction
    WHERE interaction.target_id = ${recipientId}::uuid AND interaction.kind = 'THICH'
      AND interaction.actor_id = ANY(${[...actorIds]}::uuid[]) AND ${PENDING_INCOMING_LIKE_SQL}
  `);
  return new Set(rows.map((row) => row.actorId.toLowerCase()));
}

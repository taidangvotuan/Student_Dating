import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import {
  ACTIVE_STUDENT_VERIFIED_SQL,
  type DiscoveryFeedRow,
} from '../discovery/discovery.queries.js';

const LIKED = Prisma.sql`interaction.kind = 'THICH'`;
const SKIPPED = Prisma.sql`interaction.kind = 'BO_QUA'`;

/** Visible profiles the viewer answered with one kind (liked or skipped), ordered by target ID. */
function buildAnsweredProfilesQuery(
  studentId: string,
  kind: Prisma.Sql,
  limit: number,
  cursor?: string,
): Prisma.Sql {
  return Prisma.sql`
    SELECT candidate.student_id::text AS "studentId",
      shown.profile->>'fullName' AS "fullName", (shown.profile->>'age')::int AS age,
      shown.profile->>'gender' AS gender, shown.profile->>'bio' AS bio,
      shown.profile->>'faculty' AS faculty, shown.profile->>'cohort' AS cohort,
      shown.profile->>'connectionGoal' AS "connectionGoal",
      shown.profile->>'avatarAssetId' AS "avatarAssetId",
      ARRAY(SELECT interest->>'name' FROM jsonb_array_elements(coalesce(shown.profile->'interests', '[]'::jsonb)) interest) AS interests,
      ${ACTIVE_STUDENT_VERIFIED_SQL} AS verified
    FROM public.interactions interaction
    JOIN public.profiles candidate ON candidate.student_id = interaction.target_id
    JOIN public.students student ON student.id = candidate.student_id
    CROSS JOIN LATERAL (SELECT student_private.public_profile(candidate.student_id) AS profile) shown
    WHERE interaction.actor_id = ${studentId}::uuid AND ${kind}
      AND candidate.visibility = 'CON_HOAT_DONG' AND student.account_status = 'HOAT_DONG'
      AND student_private.is_pilot_member(candidate.student_id)
      AND student_private.is_profile_published(candidate.student_id)
      AND NOT EXISTS (SELECT 1 FROM public.blocks block WHERE
        (block.blocker_id = interaction.actor_id AND block.blocked_id = candidate.student_id) OR
        (block.blocker_id = candidate.student_id AND block.blocked_id = interaction.actor_id))
      ${cursor ? Prisma.sql`AND interaction.target_id > ${cursor}::uuid` : Prisma.empty}
    ORDER BY interaction.target_id ASC LIMIT ${limit + 1}
  `;
}

export function buildLikedProfilesQuery(studentId: string, limit: number, cursor?: string): Prisma.Sql {
  return buildAnsweredProfilesQuery(studentId, LIKED, limit, cursor);
}

/** Profiles the viewer skipped, kept so the student can change their mind later. */
export function buildSkippedProfilesQuery(studentId: string, limit: number, cursor?: string): Prisma.Sql {
  return buildAnsweredProfilesQuery(studentId, SKIPPED, limit, cursor);
}

/**
 * First likes the viewer has not answered yet. Pairs that already matched (including cancelled
 * matches, whose reconnect likes stay private), skipped or blocked profiles are excluded.
 */
export function buildReceivedLikesQuery(studentId: string, limit: number, cursor?: string): Prisma.Sql {
  return Prisma.sql`
    SELECT candidate.student_id::text AS "studentId",
      shown.profile->>'fullName' AS "fullName", (shown.profile->>'age')::int AS age,
      shown.profile->>'gender' AS gender, shown.profile->>'bio' AS bio,
      shown.profile->>'faculty' AS faculty, shown.profile->>'cohort' AS cohort,
      shown.profile->>'connectionGoal' AS "connectionGoal",
      shown.profile->>'avatarAssetId' AS "avatarAssetId",
      ARRAY(SELECT interest->>'name' FROM jsonb_array_elements(coalesce(shown.profile->'interests', '[]'::jsonb)) interest) AS interests,
      ${ACTIVE_STUDENT_VERIFIED_SQL} AS verified
    FROM public.interactions interaction
    JOIN public.profiles candidate ON candidate.student_id = interaction.actor_id
    JOIN public.students student ON student.id = candidate.student_id
    CROSS JOIN LATERAL (SELECT student_private.public_profile(candidate.student_id) AS profile) shown
    WHERE interaction.target_id = ${studentId}::uuid AND interaction.kind = 'THICH'
      AND candidate.visibility = 'CON_HOAT_DONG' AND student.account_status = 'HOAT_DONG'
      AND student_private.is_pilot_member(candidate.student_id)
      AND student_private.is_profile_published(candidate.student_id)
      AND NOT EXISTS (SELECT 1 FROM public.interactions answer
        WHERE answer.actor_id = interaction.target_id AND answer.target_id = interaction.actor_id)
      AND NOT EXISTS (SELECT 1 FROM public.matches match WHERE
        (match.student_a_id = interaction.actor_id AND match.student_b_id = interaction.target_id) OR
        (match.student_a_id = interaction.target_id AND match.student_b_id = interaction.actor_id))
      AND NOT EXISTS (SELECT 1 FROM public.blocks block WHERE
        (block.blocker_id = interaction.actor_id AND block.blocked_id = interaction.target_id) OR
        (block.blocker_id = interaction.target_id AND block.blocked_id = interaction.actor_id))
      ${cursor ? Prisma.sql`AND interaction.actor_id > ${cursor}::uuid` : Prisma.empty}
    ORDER BY interaction.actor_id ASC LIMIT ${limit + 1}
  `;
}

type QueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** Runs a query that fetched one extra row and returns the page with its keyset cursor. */
async function readPage(db: QueryClient, query: Prisma.Sql, limit: number) {
  const rows = await db.$queryRaw<DiscoveryFeedRow[]>(query);
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items, nextCursor: more ? items.at(-1)!.studentId : null };
}

export async function listReceivedLikes(
  studentId: string,
  limit: number,
  cursor?: string,
  db: QueryClient = prisma,
) {
  return readPage(db, buildReceivedLikesQuery(studentId, limit, cursor), limit);
}

export async function listLikedProfiles(
  studentId: string,
  limit: number,
  cursor?: string,
  db: QueryClient = prisma,
) {
  return readPage(db, buildLikedProfilesQuery(studentId, limit, cursor), limit);
}

export async function listSkippedProfiles(
  studentId: string,
  limit: number,
  cursor?: string,
  db: QueryClient = prisma,
) {
  return readPage(db, buildSkippedProfilesQuery(studentId, limit, cursor), limit);
}

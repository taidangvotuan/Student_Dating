import { Prisma } from "@prisma/client";

export interface DiscoverySearchCriteria {
  readonly minAge: number;
  readonly maxAge: number;
  readonly preferredGender: string | null;
  readonly preferredFaculty: string | null;
  readonly verifiedOnly: boolean;
  readonly preferredCohort?: string | null;
  readonly interestIds?: readonly string[];
}

export interface DiscoveryFeedRow {
  readonly studentId: string;
  readonly fullName: string;
  readonly age: number | null;
  readonly cohort?: string | null;
  readonly avatarAssetId?: string | null;
  readonly gender: string | null;
  readonly bio: string | null;
  readonly faculty: string | null;
  readonly connectionGoal: string | null;
  readonly interests: string[];
  readonly verified: boolean;
}

/** SQL expression checking whether `candidate.student_id` has an active, confirmed, 18+ UIT roster verification. */
export const ACTIVE_STUDENT_VERIFIED_SQL = Prisma.sql`EXISTS (
  SELECT 1
  FROM student_private.student_identities i
  JOIN student_private.student_roster r USING (student_number)
  JOIN auth.users u ON u.id = i.student_id
  WHERE i.student_id = candidate.student_id
    AND u.email_confirmed_at IS NOT NULL
    AND r.active
    AND r.email = lower(btrim(u.email))
    AND r.birth_date <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date
)`;

export function buildDiscoveryFeedQuery(
  studentId: string,
  criteria: DiscoverySearchCriteria,
  limit: number,
  offset: number,
): Prisma.Sql {
  return Prisma.sql`
    WITH viewer AS (
      SELECT ${studentId}::uuid AS student_id, ${criteria.minAge}::int AS min_age,
        ${criteria.maxAge}::int AS max_age, ${criteria.preferredGender}::text AS preferred_gender,
        ${criteria.preferredFaculty}::text AS preferred_faculty, ${criteria.preferredCohort ?? null}::text AS preferred_cohort
    ), candidate_profiles AS (
      SELECT candidate.*, viewer.student_id AS viewer_id, viewer.min_age, viewer.max_age,
        viewer.preferred_gender, viewer.preferred_faculty, viewer.preferred_cohort,
        student_private.public_profile(candidate.student_id) AS public_data,
        EXTRACT(YEAR FROM age((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, candidate.birth_date))::int AS candidate_age
      FROM public.profiles AS candidate
      JOIN public.students AS student ON student.id = candidate.student_id
      CROSS JOIN viewer
      WHERE candidate.student_id <> viewer.student_id
        AND candidate.visibility = 'CON_HOAT_DONG'
        AND student.account_status = 'HOAT_DONG'
        AND student_private.is_pilot_member(candidate.student_id)
        AND student_private.is_profile_published(candidate.student_id)
    ), eligible_candidates AS (
      SELECT candidate.* FROM candidate_profiles AS candidate
      WHERE candidate.candidate_age BETWEEN candidate.min_age AND candidate.max_age
        AND (candidate.public_data->>'age' IS NOT NULL OR (candidate.min_age = 18 AND candidate.max_age = 100))
        AND (candidate.preferred_gender IS NULL OR (candidate.gender = candidate.preferred_gender AND candidate.public_data->>'gender' IS NOT NULL))
        AND (candidate.preferred_faculty IS NULL OR (candidate.faculty = candidate.preferred_faculty AND candidate.public_data->>'faculty' IS NOT NULL))
        AND (candidate.preferred_cohort IS NULL OR (candidate.cohort = candidate.preferred_cohort AND candidate.public_data->>'cohort' IS NOT NULL))
        AND NOT EXISTS (SELECT 1 FROM public.interactions AS interaction WHERE interaction.actor_id = candidate.viewer_id AND interaction.target_id = candidate.student_id)
        AND NOT EXISTS (SELECT 1 FROM public.matches AS match WHERE match.status <> 'DA_HUY' AND (
          (match.student_a_id = candidate.viewer_id AND match.student_b_id = candidate.student_id) OR
          (match.student_b_id = candidate.viewer_id AND match.student_a_id = candidate.student_id)))
        AND NOT EXISTS (SELECT 1 FROM public.blocks AS block WHERE
          (block.blocker_id = candidate.viewer_id AND block.blocked_id = candidate.student_id) OR
          (block.blocker_id = candidate.student_id AND block.blocked_id = candidate.viewer_id))
        AND NOT EXISTS (
          SELECT wanted FROM unnest(${criteria.interestIds ?? []}::uuid[]) AS wanted
          WHERE NOT EXISTS (SELECT 1 FROM public.profile_interests pi JOIN public.interests i ON i.id = pi.interest_id
            WHERE pi.student_id = candidate.student_id AND pi.interest_id = wanted AND pi.is_visible AND i.is_active
              AND EXISTS (SELECT 1 FROM jsonb_array_elements(candidate.public_data->'interests') shown WHERE shown->>'id' = i.id::text))
        )
    ), ranked_candidates AS (
      SELECT candidate.*, (SELECT count(*) FROM public.profile_interests theirs
        JOIN public.profile_interests mine ON mine.interest_id = theirs.interest_id AND mine.student_id = candidate.viewer_id
        JOIN public.interests i ON i.id = theirs.interest_id
        WHERE theirs.student_id = candidate.student_id AND theirs.is_visible AND mine.is_visible AND i.is_active
          AND EXISTS (SELECT 1 FROM jsonb_array_elements(candidate.public_data->'interests') shown WHERE shown->>'id' = i.id::text)) AS ranking_score
      FROM eligible_candidates candidate
    )
    SELECT candidate.student_id::text AS "studentId",
      candidate.public_data->>'fullName' AS "fullName", (candidate.public_data->>'age')::int AS age,
      candidate.public_data->>'gender' AS gender, candidate.public_data->>'bio' AS bio,
      candidate.public_data->>'faculty' AS faculty, candidate.public_data->>'cohort' AS cohort,
      candidate.public_data->>'connectionGoal' AS "connectionGoal",
      candidate.public_data->>'avatarAssetId' AS "avatarAssetId",
      ARRAY(SELECT shown->>'name' FROM jsonb_array_elements(coalesce(candidate.public_data->'interests', '[]'::jsonb)) shown) AS interests,
      ${ACTIVE_STUDENT_VERIFIED_SQL} AS verified
    FROM ranked_candidates candidate ORDER BY candidate.ranking_score DESC, candidate.student_id ASC
    LIMIT ${limit} OFFSET ${offset}
  `;
}

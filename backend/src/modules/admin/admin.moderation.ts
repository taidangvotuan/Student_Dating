import type { PrismaClient } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { assertOperator, audit } from './admin.repository.js';
import type { RevisionQuerySchema, RevisionReviewSchema } from './admin.schemas.js';

type Revision = {
  id: string;
  studentId: string;
  displayName: string;
  bio: string | null;
  avatarAssetId: string | null;
  status: string;
  version: number;
  assignedTo: string | null;
  aiStatus: string;
  aiRiskScore: number | null;
  aiSummary: string | null;
  aiCategories: string[];
  reviewedByAi: boolean;
  createdAt: Date;
};
export function createModerationRepository(db: PrismaClient = prisma) {
  return {
    async profiles(actor: string, query: z.infer<typeof RevisionQuerySchema>) {
      const items = await db.$queryRaw<
        Revision[]
      >`SELECT r.id,r.student_id AS "studentId",p.display_name AS "displayName",
    CASE WHEN r.assigned_to=${actor}::uuid THEN r.bio END AS bio,
    CASE WHEN r.assigned_to=${actor}::uuid THEN r.avatar_asset_id END AS "avatarAssetId",
    r.status,r.version,r.assigned_to AS "assignedTo",
    r.ai_status AS "aiStatus",r.ai_risk_score::float AS "aiRiskScore",
    CASE WHEN r.assigned_to=${actor}::uuid THEN r.ai_summary END AS "aiSummary",
    r.ai_categories AS "aiCategories",r.reviewed_by_ai AS "reviewedByAi",
    r.created_at AS "createdAt"
    FROM student_private.profile_revisions r JOIN student_private.profile_settings p ON p.student_id=r.student_id
    WHERE r.status=${query.status} AND r.student_id<>${actor}::uuid
    AND ((${query.scope}='mine' AND r.assigned_to=${actor}::uuid) OR (${query.scope}='unassigned' AND r.assigned_to IS NULL))
    ORDER BY (r.ai_status = 'REVIEW') DESC, coalesce(r.ai_risk_score, 0) DESC, r.created_at, r.id
    LIMIT ${query.limit} OFFSET ${query.offset}`;
      const [count] = await db.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int total FROM student_private.profile_revisions r WHERE r.status=${query.status} AND r.student_id<>${actor}::uuid AND ((${query.scope}='mine' AND r.assigned_to=${actor}::uuid) OR (${query.scope}='unassigned' AND r.assigned_to IS NULL))`;
      return { items, total: count.total };
    },
    async claim(actor: string, id: string) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor, ['ADMIN', 'MODERATOR']);
        await tx.$queryRaw`SELECT s.id FROM public.students s WHERE s.id=(SELECT student_id FROM student_private.profile_revisions WHERE id=${id}::uuid) FOR UPDATE`;
        const [row] = await tx.$queryRaw<
          { student_id: string; assigned_to: string | null; status: string }[]
        >`SELECT student_id,assigned_to,status FROM student_private.profile_revisions WHERE id=${id}::uuid FOR UPDATE`;
        if (!row) throw new AppError(404, 'Revision not found.');
        if (row.student_id === actor) throw new AppError(403, 'Cannot review your own profile.');
        if (row.status !== 'PENDING' || (row.assigned_to && row.assigned_to !== actor))
          throw new AppError(409, 'Revision is no longer available to claim.');
        await tx.$executeRaw`UPDATE student_private.profile_revisions SET assigned_to=${actor}::uuid WHERE id=${id}::uuid`;
        await audit(tx, actor, row.student_id, 'PROFILE_CLAIMED', { id });
        return { id, assignedTo: actor };
      });
    },
    async profile(actor: string, id: string) {
      const [row] = await db.$queryRaw<
        Revision[]
      >`SELECT r.id,r.student_id AS "studentId",p.display_name AS "displayName",r.bio,r.avatar_asset_id AS "avatarAssetId",r.status,r.version,r.assigned_to AS "assignedTo",
      r.ai_status AS "aiStatus",r.ai_risk_score::float AS "aiRiskScore",r.ai_summary AS "aiSummary",r.ai_categories AS "aiCategories",r.reviewed_by_ai AS "reviewedByAi",
      r.created_at AS "createdAt"
    FROM student_private.profile_revisions r JOIN student_private.profile_settings p ON p.student_id=r.student_id WHERE r.id=${id}::uuid AND r.assigned_to=${actor}::uuid AND r.student_id<>${actor}::uuid`;
      if (!row) throw new AppError(404, 'Assigned revision not found.');
      return row;
    },
    async review(actor: string, id: string, input: z.infer<typeof RevisionReviewSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor, ['ADMIN', 'MODERATOR']);
        await tx.$queryRaw`SELECT s.id FROM public.students s WHERE s.id=(SELECT student_id FROM student_private.profile_revisions WHERE id=${id}::uuid) FOR UPDATE`;
        const [row] = await tx.$queryRaw<
          {
            student_id: string;
            assigned_to: string | null;
            status: string;
            version: number;
            bio: string;
          }[]
        >`SELECT student_id,assigned_to,status,version,bio FROM student_private.profile_revisions WHERE id=${id}::uuid FOR UPDATE`;
        if (!row) throw new AppError(404, 'Revision not found.');
        if (row.student_id === actor || row.assigned_to !== actor)
          throw new AppError(403, 'Only the assigned reviewer can review this profile.');
        if (row.status !== 'PENDING' || row.version !== input.version)
          throw new AppError(409, 'Revision changed; reload before reviewing.');
        await tx.$executeRaw`UPDATE student_private.profile_revisions SET status=${input.decision},reviewed_by=${actor}::uuid,reviewed_at=now(),reason=${input.reason} WHERE id=${id}::uuid`;
        if (input.decision === 'APPROVED') {
          await tx.$executeRaw`UPDATE student_private.profile_settings SET approved_revision_id=${id}::uuid WHERE student_id=${row.student_id}::uuid`;
          await tx.$executeRaw`UPDATE public.profiles SET bio=${row.bio},updated_at=now() WHERE student_id=${row.student_id}::uuid`;
        }
        await audit(tx, actor, row.student_id, 'PROFILE_REVIEWED', {
          id,
          version: input.version,
          decision: input.decision,
          reason: input.reason,
        });
        return { id, status: input.decision };
      });
    },
  };
}
export const moderationRepository = createModerationRepository();

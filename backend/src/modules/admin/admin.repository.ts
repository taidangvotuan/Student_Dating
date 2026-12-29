import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { disconnectPilotAccount } from '../../shared/realtime/realtime.publisher.js';
import type { AccountLookup, Page } from './admin.schemas.js';
import { z } from 'zod';
import {
  InterestPatchSchema,
  RestoreImageSchema,
  RoleSchema,
  SemesterSchema,
  SettingsSchema,
} from './admin.schemas.js';

type Db = Prisma.TransactionClient;

// Catch only the catalog statement. A constraint failure in the audit or
// classification write must not be reported as a duplicate name.
async function saveNamedRow(
  code: 'INTEREST_NAME_TAKEN' | 'INTEREST_GROUP_NAME_TAKEN' | 'SEMESTER_NAME_TAKEN',
  write: Promise<{ id: string }[]>
) {
  try {
    return await write;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || (error.code === 'P2010' && error.meta?.code === '23505'))) {
      throw new AppError(409, 'This name is already in use.', code);
    }
    throw error;
  }
}

export async function assertOperator(
  db: Db,
  actorId: string,
  roles: readonly string[] = ['ADMIN']
): Promise<string> {
  await db.$queryRaw`SELECT id FROM public.students WHERE id=${actorId}::uuid FOR SHARE`;
  await db.$queryRaw`SELECT user_id FROM public.user_roles WHERE user_id=${actorId}::uuid FOR SHARE`;
  const [actor] = await db.$queryRaw<
    { role: string }[]
  >`SELECT role::text FROM public.user_roles r JOIN public.students s ON s.id=r.user_id
 WHERE r.user_id=${actorId}::uuid AND s.account_status='HOAT_DONG' AND student_private.is_pilot_member(s.id)
 AND NOT EXISTS(SELECT 1 FROM student_private.account_controls c WHERE c.student_id=s.id AND c.deactivated_at IS NOT NULL) `;
  if (!actor || !roles.includes(actor.role))
    throw new AppError(403, 'Permission is no longer available.');
  return actor.role;
}
export async function audit(
  db: Db,
  actor: string,
  subject: string | null,
  action: string,
  details: Record<string, unknown>
): Promise<void> {
  await db.$executeRaw`INSERT INTO student_private.audit_events(actor_id,subject_id,action,details)
 VALUES(${actor}::uuid,${subject}::uuid,${action},${JSON.stringify(details)}::jsonb)`;
}
/** Keeps the first character of the address and its domain: "a***@gm.uit.edu.vn". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
}
type AccountRow = {
  id: string;
  email: string;
  role: string;
  accountStatus: string;
  deactivatedAt: Date | null;
  moderationHidden: boolean;
  hiddenImages: { assetId: string; isCurrent: boolean; uploadedAt: string }[];
};
// Staff manage roles and sanctions without seeing who uses the app, so no names are read.
const accountRows = Prisma.sql`SELECT s.id,a.email,coalesce(r.role::text,'USER') AS role,
    s.account_status::text AS "accountStatus",c.deactivated_at AS "deactivatedAt",coalesce(ps.moderation_hidden,false) AS "moderationHidden",
    coalesce((SELECT jsonb_agg(jsonb_build_object(
        'assetId',m.id,'uploadedAt',m.finalized_at,
        'isCurrent',exists(SELECT 1 FROM student_private.profile_revisions pr
          WHERE pr.id=ps.approved_revision_id AND pr.avatar_asset_id=m.id)
      ) ORDER BY m.created_at DESC,m.id)
      FROM student_private.media_assets m
      WHERE m.owner_id=s.id AND m.moderation_hidden AND m.finalized_at IS NOT NULL
    ),'[]'::jsonb) AS "hiddenImages"
    FROM public.students s JOIN auth.users a ON a.id=s.id
    LEFT JOIN public.user_roles r ON r.user_id=s.id LEFT JOIN student_private.account_controls c ON c.student_id=s.id LEFT JOIN student_private.profile_settings ps ON ps.student_id=s.id`;
export function createAdminRepository(db: PrismaClient = prisma) {
  return {
    async assignCase(
      actor: string,
      kind: 'report' | 'profile',
      id: string,
      reviewerId: string,
      reason: string
    ) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        await assertOperator(tx, reviewerId, ['ADMIN', 'MODERATOR']);
        if (kind === 'report') {
          const [row] = await tx.$queryRaw<
            { reporter_id: string; reported_student_id: string; status: string }[]
          >`SELECT reporter_id,reported_student_id,status FROM public.reports WHERE id=${id}::uuid FOR UPDATE`;
          if (!row) throw new AppError(404, 'Report not found.');
          if (
            row.reporter_id === actor ||
            row.reported_student_id === actor ||
            row.reporter_id === reviewerId ||
            row.reported_student_id === reviewerId
          )
            throw new AppError(403, 'Cannot assign a report involving the operator or reviewer.');
          if (!['CHO_DUYET', 'DANG_XU_LY'].includes(row.status))
            throw new AppError(409, 'Report already reviewed.');
          await tx.$executeRaw`INSERT INTO student_private.report_assignments(report_id,reviewer_id,assigned_by) VALUES(${id}::uuid,${reviewerId}::uuid,${actor}::uuid) ON CONFLICT(report_id) DO UPDATE SET reviewer_id=excluded.reviewer_id,assigned_by=excluded.assigned_by,assigned_at=now()`;
          await audit(tx, actor, row.reported_student_id, 'REPORT_ASSIGNED', {
            id,
            reviewerId,
            reason,
          });
        } else {
          await tx.$queryRaw`SELECT s.id FROM public.students s WHERE s.id=(SELECT student_id FROM student_private.profile_revisions WHERE id=${id}::uuid) FOR UPDATE`;
          const [row] = await tx.$queryRaw<
            { student_id: string; status: string }[]
          >`SELECT student_id,status FROM student_private.profile_revisions WHERE id=${id}::uuid FOR UPDATE`;
          if (!row) throw new AppError(404, 'Revision not found.');
          if (row.student_id === actor || row.student_id === reviewerId)
            throw new AppError(403, 'Cannot assign your own profile or assign the owner.');
          if (row.status !== 'PENDING') throw new AppError(409, 'Revision already reviewed.');
          await tx.$executeRaw`UPDATE student_private.profile_revisions SET assigned_to=${reviewerId}::uuid WHERE id=${id}::uuid`;
          await audit(tx, actor, row.student_id, 'PROFILE_ASSIGNED', { id, reviewerId, reason });
        }
        return { id, assignedTo: reviewerId };
      });
    },
    async accounts(page: Page) {
      const items = await db.$queryRaw<
        AccountRow[]
      >`${accountRows} ORDER BY s.created_at,s.id LIMIT ${page.limit} OFFSET ${page.offset}`;
      const [count] = await db.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int total FROM public.students s JOIN auth.users a ON a.id=s.id`;
      return {
        items: items.map((item) => ({ ...item, email: maskEmail(item.email) })),
        total: count.total,
      };
    },
    /**
     * Finds one account and records who looked, including when nothing matches. The audit row
     * never holds the address, and the result shows it in full only to an admin who typed it.
     */
    async lookupAccount(actor: string, input: AccountLookup) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const byEmail = 'email' in input;
        const match = byEmail
          ? Prisma.sql`lower(btrim(a.email))=${input.email}`
          : Prisma.sql`s.id=${input.id}::uuid`;
        const [account] = await tx.$queryRaw<AccountRow[]>`${accountRows} WHERE ${match}`;
        await audit(tx, actor, account?.id ?? null, 'ACCOUNT_LOOKUP', {
          by: byEmail ? 'email' : 'id',
        });
        if (!account) return { items: [], total: 0 };
        return {
          items: [byEmail ? account : { ...account, email: maskEmail(account.email) }],
          total: 1,
        };
      });
    },
    async assignRole(actor: string, id: string, input: z.infer<typeof RoleSchema>) {
      const value = await db.$transaction(async (tx) => {
        // Serialize every role mutation, then recheck the actor under the same lock.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(78914421)::text`;
        await assertOperator(tx, actor);
        const [target] = await tx.$queryRaw<
          { role: string }[]
        >`SELECT coalesce(r.role::text,'USER') role FROM public.students s LEFT JOIN public.user_roles r ON r.user_id=s.id WHERE s.id=${id}::uuid FOR UPDATE OF s`;
        if (!target) throw new AppError(404, 'Account not found.');
        if (target.role === 'ADMIN' && input.role !== 'ADMIN') {
          const [count] = await tx.$queryRaw<
            { count: number }[]
          >`SELECT count(*)::int count FROM public.user_roles r JOIN public.students s ON s.id=r.user_id WHERE r.role='ADMIN' AND s.account_status='HOAT_DONG' AND s.id<>${id}::uuid AND student_private.is_pilot_member(s.id) AND NOT EXISTS(SELECT 1 FROM student_private.account_controls c WHERE c.student_id=s.id AND c.deactivated_at IS NOT NULL)`;
          if (count.count === 0)
            throw new AppError(409, 'The last active administrator cannot be demoted.');
        }
        await tx.$executeRaw`INSERT INTO public.user_roles(user_id,role) VALUES(${id}::uuid,${input.role}::public."UserRole") ON CONFLICT(user_id) DO UPDATE SET role=excluded.role,updated_at=now()`;
        await audit(tx, actor, id, 'ROLE_CHANGED', {
          from: target.role,
          to: input.role,
          reason: input.reason,
        });
        return { userId: id, role: input.role };
      });
      disconnectPilotAccount(id);
      return value;
    },
    async restore(actor: string, id: string, reason: string) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const changed =
          await tx.$executeRaw`UPDATE public.students SET account_status='HOAT_DONG',updated_at=now() WHERE id=${id}::uuid AND account_status<>'HOAT_DONG'`;
        if (!changed) throw new AppError(409, 'Account is not suspended or banned.');
        await tx.$executeRaw`UPDATE student_private.account_sanctions SET revoked_at=now() WHERE student_id=${id}::uuid AND revoked_at IS NULL AND action IN ('SUSPEND','BAN')`;
        await audit(tx, actor, id, 'ACCOUNT_RESTORED', { reason });
        return { accountStatus: 'HOAT_DONG' };
      });
    },
    async restoreProfile(actor: string, id: string, reason: string) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        if (actor === id) throw new AppError(403, 'Cannot restore your own moderated profile.');
        await tx.$queryRaw`SELECT id FROM public.students WHERE id=${id}::uuid FOR UPDATE`;
        const changed =
          await tx.$executeRaw`UPDATE student_private.profile_settings SET moderation_hidden=false WHERE student_id=${id}::uuid AND moderation_hidden`;
        if (!changed) throw new AppError(409, 'Profile is not hidden by moderation.');
        await tx.$executeRaw`UPDATE student_private.account_sanctions a SET revoked_at=now() FROM public.reports r WHERE a.report_id=r.id AND a.student_id=${id}::uuid AND a.action='HIDE_CONTENT' AND a.revoked_at IS NULL AND coalesce(r.context->>'type','PROFILE')='PROFILE'`;
        await audit(tx, actor, id, 'PROFILE_RESTORED', { reason });
        return { moderationHidden: false };
      });
    },
    async restoreImage(actor: string, id: string, input: z.infer<typeof RestoreImageSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        if (actor === id) throw new AppError(403, 'Cannot restore your own moderated image.');
        await tx.$queryRaw`SELECT id FROM public.students WHERE id=${id}::uuid FOR UPDATE`;
        const changed = await tx.$executeRaw`UPDATE student_private.media_assets SET moderation_hidden=false
          WHERE id=${input.assetId}::uuid AND owner_id=${id}::uuid AND finalized_at IS NOT NULL AND moderation_hidden`;
        if (!changed) throw new AppError(409, 'This image is not hidden for this account.');
        await tx.$executeRaw`UPDATE student_private.account_sanctions a SET revoked_at=now()
          FROM public.reports r WHERE a.report_id=r.id AND a.student_id=${id}::uuid
          AND r.reported_student_id=a.student_id AND a.action='HIDE_CONTENT' AND a.revoked_at IS NULL
          AND r.context->>'type'='IMAGE' AND lower(r.context->>'id')=${input.assetId}`;
        await audit(tx, actor, id, 'IMAGE_RESTORED', input);
        return { assetId: input.assetId, moderationHidden: false };
      });
    },
    async interests() {
      const items = await db.$queryRaw<
        Record<string, unknown>[]
      >`SELECT i.id,i.name,i.is_active AS "isActive",c.group_id AS "groupId" FROM public.interests i LEFT JOIN student_private.interest_classifications c ON c.interest_id=i.id ORDER BY i.name`;
      const groups = await db.$queryRaw<
        Record<string, unknown>[]
      >`SELECT id,name,is_active AS "isActive" FROM student_private.interest_groups ORDER BY name`;
      return { items, groups };
    },
    async saveGroup(
      actor: string,
      id: string | null,
      input: { name?: string; isActive?: boolean }
    ) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const [row] = await saveNamedRow('INTEREST_GROUP_NAME_TAKEN', id
          ? tx.$queryRaw`UPDATE student_private.interest_groups SET name=coalesce(${input.name ?? null},name),is_active=coalesce(${input.isActive ?? null},is_active) WHERE id=${id}::uuid RETURNING id`
          : tx.$queryRaw`INSERT INTO student_private.interest_groups(name,is_active) VALUES(${input.name},${input.isActive ?? true}) RETURNING id`
        );
        if (!row) throw new AppError(404, 'Interest group not found.');
        await audit(tx, actor, null, 'INTEREST_GROUP_CHANGED', { id: row.id, ...input });
        return row;
      });
    },
    async saveInterest(
      actor: string,
      id: string | null,
      input: z.infer<typeof InterestPatchSchema>
    ) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        if (input.groupId) {
          const groups =
            await tx.$queryRaw`SELECT id FROM student_private.interest_groups WHERE id=${input.groupId}::uuid AND is_active`;
          if (!Array.isArray(groups) || !groups.length)
            throw new AppError(422, 'Active group not found.');
        }
        const [row] = await saveNamedRow('INTEREST_NAME_TAKEN', id
          ? tx.$queryRaw`UPDATE public.interests SET name=coalesce(${input.name ?? null},name),is_active=coalesce(${input.isActive ?? null},is_active),updated_at=now() WHERE id=${id}::uuid RETURNING id`
          : tx.$queryRaw`INSERT INTO public.interests(name,is_active) VALUES(${input.name},${input.isActive ?? true}) RETURNING id`
        );
        if (!row) throw new AppError(404, 'Interest not found.');
        if (input.groupId !== undefined)
          await tx.$executeRaw`INSERT INTO student_private.interest_classifications(interest_id,group_id) VALUES(${row.id}::uuid,${input.groupId}::uuid) ON CONFLICT(interest_id) DO UPDATE SET group_id=excluded.group_id`;
        await audit(tx, actor, null, 'INTEREST_CHANGED', { id: row.id, ...input });
        return row;
      });
    },
    async settings() {
      const [settings] = await db.$queryRaw<
        Record<string, unknown>[]
      >`SELECT a.version,a.community_rules AS "communityRules",a.ai_moderation_config AS "aiModerationConfig" FROM student_private.application_settings a WHERE a.singleton`;
      return settings;
    },
    async updateSettings(actor: string, input: z.infer<typeof SettingsSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const changed = input.aiModerationConfig
          ? await tx.$executeRaw`UPDATE student_private.application_settings SET version=version+1,community_rules=${input.communityRules},ai_moderation_config=${JSON.stringify(input.aiModerationConfig)}::jsonb,updated_at=now() WHERE singleton AND version=${input.version}`
          : await tx.$executeRaw`UPDATE student_private.application_settings SET version=version+1,community_rules=${input.communityRules},updated_at=now() WHERE singleton AND version=${input.version}`;
        if (!changed) throw new AppError(409, 'Settings changed; reload before saving.');
        await audit(tx, actor, null, 'SETTINGS_CHANGED', { version: input.version + 1 });
        return { ...input, version: input.version + 1 };
      });
    },
    async semesters() {
      return {
        items: await db.$queryRaw<
          Record<string, unknown>[]
        >`SELECT id,name,starts_on::text AS "startsOn",ends_on::text AS "endsOn" FROM student_private.semesters ORDER BY starts_on DESC`,
      };
    },
    async createSemester(actor: string, input: z.infer<typeof SemesterSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const [row] = await saveNamedRow('SEMESTER_NAME_TAKEN',
          tx.$queryRaw`INSERT INTO student_private.semesters(name,starts_on,ends_on) VALUES(${input.name},${input.startsOn}::date,${input.endsOn}::date) RETURNING id`
        );
        await audit(tx, actor, null, 'SEMESTER_CREATED', { id: row.id, ...input });
        return row;
      });
    },
  };
}
export const adminRepository = createAdminRepository();

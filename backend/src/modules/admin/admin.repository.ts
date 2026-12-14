import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { disconnectPilotAccount } from '../../shared/realtime/realtime.publisher.js';
import { validateRosterCsv } from './admin.csv.js';
import type { Page } from './admin.schemas.js';
import { z } from 'zod';
import {
  IdentityReviewSchema,
  InterestPatchSchema,
  RoleSchema,
  SemesterSchema,
  SettingsSchema,
} from './admin.schemas.js';

type Db = Prisma.TransactionClient;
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
        Record<string, unknown>[]
      >`SELECT s.id,p.full_name AS "fullName",a.email,coalesce(r.role::text,'USER') AS role,
    s.account_status::text AS "accountStatus",c.deactivated_at AS "deactivatedAt",coalesce(ps.moderation_hidden,false) AS "moderationHidden"
    FROM public.students s JOIN auth.users a ON a.id=s.id LEFT JOIN public.profiles p ON p.student_id=s.id
    LEFT JOIN public.user_roles r ON r.user_id=s.id LEFT JOIN student_private.account_controls c ON c.student_id=s.id LEFT JOIN student_private.profile_settings ps ON ps.student_id=s.id
    ORDER BY s.created_at,s.id LIMIT ${page.limit} OFFSET ${page.offset}`;
      const [count] = await db.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int total FROM public.students`;
      return { items, total: count.total };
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
        await tx.$executeRaw`UPDATE student_private.account_sanctions a SET revoked_at=now() FROM public.reports r WHERE a.report_id=r.id AND a.student_id=${id}::uuid AND a.action='HIDE_CONTENT' AND a.revoked_at IS NULL AND coalesce(r.context->>'type','PROFILE') IN('PROFILE','IMAGE')`;
        await audit(tx, actor, id, 'PROFILE_RESTORED', { reason });
        return { moderationHidden: false };
      });
    },
    async roster(page: Page) {
      const items = await db.$queryRaw<
        Record<string, unknown>[]
      >`SELECT student_number AS "studentNumber",email,full_name AS "fullName",birth_date::text AS "birthDate",faculty,class_name AS "className",cohort,active FROM student_private.student_roster ORDER BY student_number LIMIT ${page.limit} OFFSET ${page.offset}`;
      const [count] = await db.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int total FROM student_private.student_roster`;
      return { items, total: count.total };
    },
    async importRoster(actor: string, csv: string, dryRun: boolean) {
      const validated = validateRosterCsv(csv);
      if (validated.errors.length)
        return { valid: false, rows: validated.rows.length, errors: validated.errors, imported: 0 };
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(78914422)::text`;
        const payload = JSON.stringify(validated.rows);
        // Lock the same roster records as identity completion before checking linked
        // identities. This prevents an import racing a newly verified student.
        await tx.$queryRaw`SELECT r.student_number FROM student_private.student_roster r
      JOIN jsonb_array_elements(${payload}::jsonb) input ON r.student_number=input->>'studentNumber' OR r.email=input->>'email'
      ORDER BY r.student_number FOR UPDATE OF r`;
        const conflicts = await tx.$queryRaw<
          { row: number }[]
        >`SELECT DISTINCT (input.position+1)::int AS "row"
      FROM jsonb_array_elements(${payload}::jsonb) WITH ORDINALITY input(value,position)
      JOIN student_private.student_roster r ON (r.email=input.value->>'email' AND r.student_number<>input.value->>'studentNumber')
      OR(r.student_number=input.value->>'studentNumber' AND EXISTS(SELECT 1 FROM student_private.student_identities i WHERE i.student_number=r.student_number)
       AND (r.email<>input.value->>'email' OR r.full_name<>input.value->>'fullName' OR r.birth_date<>(input.value->>'birthDate')::date
         OR r.faculty<>input.value->>'faculty' OR r.class_name<>input.value->>'className' OR r.cohort<>input.value->>'cohort')) ORDER BY "row"`;
        const errors = conflicts.map(({ row }) => ({
          row,
          message:
            'Email belongs to another identity, or linked identity requires a correction request.',
        }));
        if (errors.length || dryRun)
          return { valid: !errors.length, rows: validated.rows.length, errors, imported: 0 };
        await tx.$executeRaw`INSERT INTO student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
      SELECT value->>'studentNumber',value->>'email',value->>'fullName',(value->>'birthDate')::date,value->>'faculty',value->>'className',value->>'cohort'
      FROM jsonb_array_elements(${payload}::jsonb)
      ON CONFLICT(student_number) DO UPDATE SET email=excluded.email,full_name=excluded.full_name,birth_date=excluded.birth_date,faculty=excluded.faculty,class_name=excluded.class_name,cohort=excluded.cohort,updated_at=now()`;
        await tx.$executeRaw`INSERT INTO student_private.pilot_invitations(email) SELECT value->>'email' FROM jsonb_array_elements(${payload}::jsonb) ON CONFLICT DO NOTHING`;
        await audit(tx, actor, null, 'ROSTER_IMPORTED', { count: validated.rows.length });
        return {
          valid: true,
          rows: validated.rows.length,
          errors: [],
          imported: validated.rows.length,
        };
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
        const [row] = id
          ? await tx.$queryRaw<
              { id: string }[]
            >`UPDATE student_private.interest_groups SET name=coalesce(${input.name ?? null},name),is_active=coalesce(${input.isActive ?? null},is_active) WHERE id=${id}::uuid RETURNING id`
          : await tx.$queryRaw<
              { id: string }[]
            >`INSERT INTO student_private.interest_groups(name,is_active) VALUES(${input.name},${input.isActive ?? true}) RETURNING id`;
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
        const [row] = id
          ? await tx.$queryRaw<
              { id: string }[]
            >`UPDATE public.interests SET name=coalesce(${input.name ?? null},name),is_active=coalesce(${input.isActive ?? null},is_active),updated_at=now() WHERE id=${id}::uuid RETURNING id`
          : await tx.$queryRaw<
              { id: string }[]
            >`INSERT INTO public.interests(name,is_active) VALUES(${input.name},${input.isActive ?? true}) RETURNING id`;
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
      >`SELECT a.version,p.signups_open AS "signupsOpen",a.email_domains AS "emailDomains",a.community_rules AS "communityRules",a.ai_moderation_config AS "aiModerationConfig" FROM student_private.application_settings a CROSS JOIN student_private.pilot_settings p WHERE a.singleton AND p.singleton`;
      return settings;
    },
    async updateSettings(actor: string, input: z.infer<typeof SettingsSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const changed = input.aiModerationConfig
          ? await tx.$executeRaw`UPDATE student_private.application_settings SET version=version+1,email_domains=${JSON.stringify([...new Set(input.emailDomains)])}::jsonb,community_rules=${input.communityRules},ai_moderation_config=${JSON.stringify(input.aiModerationConfig)}::jsonb,updated_at=now() WHERE singleton AND version=${input.version}`
          : await tx.$executeRaw`UPDATE student_private.application_settings SET version=version+1,email_domains=${JSON.stringify([...new Set(input.emailDomains)])}::jsonb,community_rules=${input.communityRules},updated_at=now() WHERE singleton AND version=${input.version}`;
        if (!changed) throw new AppError(409, 'Settings changed; reload before saving.');
        await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open=${input.signupsOpen} WHERE singleton`;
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
        const [row] = await tx.$queryRaw<
          { id: string }[]
        >`INSERT INTO student_private.semesters(name,starts_on,ends_on) VALUES(${input.name},${input.startsOn}::date,${input.endsOn}::date) RETURNING id`;
        await audit(tx, actor, null, 'SEMESTER_CREATED', { id: row.id, ...input });
        return row;
      });
    },
    async identityRequests(page: Page) {
      return {
        items: await db.$queryRaw<
          Record<string, unknown>[]
        >`SELECT id,student_id AS "studentId",changes,reason,status,created_at AS "createdAt" FROM student_private.identity_requests WHERE status='PENDING' ORDER BY created_at,id LIMIT ${page.limit} OFFSET ${page.offset}`,
      };
    },
    async reviewIdentity(actor: string, id: string, input: z.infer<typeof IdentityReviewSchema>) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        await tx.$queryRaw`SELECT s.id FROM public.students s WHERE s.id=(SELECT student_id FROM student_private.identity_requests WHERE id=${id}::uuid) FOR UPDATE`;
        const [request] = await tx.$queryRaw<
          { student_id: string; changes: unknown; status: string }[]
        >`SELECT student_id,changes,status FROM student_private.identity_requests WHERE id=${id}::uuid FOR UPDATE`;
        if (!request) throw new AppError(404, 'Identity request not found.');
        if (request.student_id === actor)
          throw new AppError(403, 'Cannot review your own identity.');
        if (request.status !== 'PENDING') throw new AppError(409, 'Request already reviewed.');
        if (input.decision === 'APPROVED') {
          const changes = z
            .object({
              fullName: z.string().trim().min(2).max(200).optional(),
              birthDate: z.iso.date().optional(),
              faculty: z.string().trim().min(1).max(200).optional(),
              className: z.string().trim().min(1).max(200).optional(),
              cohort: z.string().trim().min(1).max(50).optional(),
            })
            .strict()
            .parse(request.changes);
          if (changes.birthDate) {
            const [age] = await tx.$queryRaw<
              { valid: boolean }[]
            >`SELECT ${changes.birthDate}::date <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date AS valid`;
            if (!age.valid) throw new AppError(422, 'Student must remain at least 18 years old.');
          }
          const changed =
            await tx.$executeRaw`UPDATE student_private.student_roster r SET full_name=coalesce(${changes.fullName ?? null},r.full_name),birth_date=coalesce(${changes.birthDate ?? null}::date,r.birth_date),faculty=coalesce(${changes.faculty ?? null},r.faculty),class_name=coalesce(${changes.className ?? null},r.class_name),cohort=coalesce(${changes.cohort ?? null},r.cohort),updated_at=now() FROM student_private.student_identities i WHERE i.student_id=${request.student_id}::uuid AND r.student_number=i.student_number`;
          if (!changed) throw new AppError(409, 'Student identity is not linked to the roster.');
          await tx.$executeRaw`UPDATE public.profiles SET full_name=coalesce(${changes.fullName ?? null},full_name),birth_date=coalesce(${changes.birthDate ?? null}::date,birth_date),faculty=coalesce(${changes.faculty ?? null},faculty),cohort=coalesce(${changes.cohort ?? null},cohort),updated_at=now() WHERE student_id=${request.student_id}::uuid`;
        }
        await tx.$executeRaw`UPDATE student_private.identity_requests SET status=${input.decision},reviewed_by=${actor}::uuid,reviewed_at=now(),review_note=${input.reason} WHERE id=${id}::uuid`;
        await audit(tx, actor, request.student_id, 'IDENTITY_REVIEWED', {
          id,
          decision: input.decision,
          reason: input.reason,
        });
        return { id, status: input.decision };
      });
    },
  };
}
export const adminRepository = createAdminRepository();

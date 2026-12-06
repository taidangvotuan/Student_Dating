import { Prisma, type PrismaClient, type UserRole } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { disconnectPilotAccount } from '../../shared/realtime/realtime.publisher.js';
import type { z } from 'zod';
import type { IdentityRequestSchema } from './account.schemas.js';

export interface AccountIdentity {
  studentNumber: string;
  fullName: string;
  birthDate: string;
  faculty: string;
  className: string;
  cohort: string;
}
interface StatusRow {
  id: string;
  role: UserRole;
  email: string;
  emailVerified: boolean;
  accountStatus: string;
  deactivated: boolean;
  identity: AccountIdentity | null;
}
export function createAccountService(
  db: PrismaClient = prisma,
  disconnect = disconnectPilotAccount
) {
  async function status(id: string) {
    const [row] = await db.$queryRaw<StatusRow[]>`
      SELECT s.id,coalesce(ur.role::text,'USER') AS role,a.email,(a.email_confirmed_at IS NOT NULL) AS "emailVerified",
        s.account_status::text AS "accountStatus",(c.deactivated_at IS NOT NULL) AS deactivated,
        CASE WHEN i.student_id IS NOT NULL THEN jsonb_build_object('studentNumber',r.student_number,'fullName',r.full_name,
          'birthDate',to_char(r.birth_date,'YYYY-MM-DD'),'faculty',r.faculty,'className',r.class_name,'cohort',r.cohort) END AS identity
      FROM public.students s JOIN auth.users a ON a.id=s.id LEFT JOIN public.user_roles ur ON ur.user_id=s.id
      LEFT JOIN student_private.account_controls c ON c.student_id=s.id
      LEFT JOIN student_private.student_identities i ON i.student_id=s.id LEFT JOIN student_private.student_roster r USING(student_number)
      WHERE s.id=${id}::uuid
    `;
    if (!row) throw new AppError(404, 'Account not found.');
    return {
      ...row,
      enrolled: row.identity !== null,
      canReactivate:
        row.emailVerified &&
        row.deactivated &&
        row.accountStatus === 'HOAT_DONG',
    };
  }
  async function enroll(id: string, studentNumber: string) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM public.students WHERE id=${id}::uuid FOR UPDATE`;
      const [account] = await tx.$queryRaw<{ eligible: boolean }[]>`
        SELECT (a.email_confirmed_at IS NOT NULL AND s.account_status='HOAT_DONG' AND r.active
          AND r.birth_date <= ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date) AS eligible
        FROM auth.users a JOIN public.students s ON s.id=a.id
        JOIN student_private.student_roster r ON r.email=lower(btrim(a.email)) AND r.student_number=${studentNumber}
        WHERE a.id=${id}::uuid FOR UPDATE OF r
      `;
      if (!account?.eligible)
        throw new AppError(
          403,
          'Confirmed email and student number must match the admitted roster.'
        );
      const identities = await tx.$queryRaw<
        { student_id: string; student_number: string }[]
      >`
        SELECT student_id,student_number FROM student_private.student_identities WHERE student_id=${id}::uuid OR student_number=${studentNumber}
      `;
      if (
        identities.some(
          (entry) =>
            entry.student_id !== id || entry.student_number !== studentNumber
        )
      )
        throw new AppError(409, 'This student identity is already assigned.');
      await tx.$executeRaw`INSERT INTO student_private.student_identities(student_id,student_number) VALUES(${id}::uuid,${studentNumber}) ON CONFLICT(student_id) DO NOTHING`;
      await tx.$executeRaw`UPDATE public.profiles p SET full_name=r.full_name,birth_date=r.birth_date,faculty=r.faculty,cohort=r.cohort
        FROM student_private.student_roster r WHERE p.student_id=${id}::uuid AND r.student_number=${studentNumber}`;
      await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id) VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
      await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id) VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
    });
    return status(id);
  }
  async function deactivate(id: string) {
    await db.$transaction(async (tx) => {
      // Share the role-mutation lock so two administrators cannot both leave the last-admin check.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(78914421)::text`;
      const [row] = await tx.$queryRaw<
        { account_status: string; role: string }[]
      >`
        SELECT s.account_status::text,coalesce(r.role::text,'USER') AS role FROM public.students s
        LEFT JOIN public.user_roles r ON r.user_id=s.id WHERE s.id=${id}::uuid FOR UPDATE OF s`;
      if (row?.account_status !== 'HOAT_DONG')
        throw new AppError(
          403,
          'A sanctioned account cannot change its account lifecycle.'
        );
      if (row.role === 'ADMIN') {
        const [other] = await tx.$queryRaw<{ exists: boolean }[]>`SELECT EXISTS(
          SELECT 1 FROM public.students s JOIN public.user_roles r ON r.user_id=s.id
          WHERE r.role='ADMIN' AND s.id<>${id}::uuid AND s.account_status='HOAT_DONG' AND student_private.is_pilot_member(s.id))`;
        if (!other?.exists)
          throw new AppError(
            409,
            'The last active administrator cannot deactivate.'
          );
      }
      await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id,deactivated_at) VALUES(${id}::uuid,now())
        ON CONFLICT(student_id) DO UPDATE SET deactivated_at=coalesce(account_controls.deactivated_at,excluded.deactivated_at)`;
    });
    disconnect(id);
    return status(id);
  }
  async function reactivate(id: string) {
    await db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ eligible: boolean }[]>`
        SELECT (s.account_status='HOAT_DONG' AND a.email_confirmed_at IS NOT NULL) AS eligible
        FROM public.students s JOIN auth.users a ON a.id=s.id WHERE s.id=${id}::uuid FOR UPDATE OF s
      `;
      if (!row?.eligible)
        throw new AppError(
          403,
          'A suspended or banned account cannot reactivate itself.'
        );
      await tx.$executeRaw`UPDATE student_private.account_controls SET deactivated_at=NULL WHERE student_id=${id}::uuid`;
    });
    return status(id);
  }
  async function requestIdentity(
    id: string,
    input: z.infer<typeof IdentityRequestSchema>
  ) {
    return db.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<{ eligible: boolean }[]>`
        SELECT (account_status='HOAT_DONG' AND student_private.is_pilot_member(id)) AS eligible
        FROM public.students WHERE id=${id}::uuid FOR UPDATE`;
      if (!account?.eligible)
        throw new AppError(403, 'An active verified account is required.');
      const [identity] = await tx.$queryRaw<
        { student_id: string }[]
      >`SELECT student_id FROM student_private.student_identities WHERE student_id=${id}::uuid`;
      if (!identity)
        throw new AppError(
          409,
          'Enroll before requesting an identity correction.'
        );
      const [pending] = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM student_private.identity_requests WHERE student_id=${id}::uuid AND status='PENDING'`;
      if (pending)
        throw new AppError(409, 'An identity correction is already pending.');
      const [result] = await tx.$queryRaw<
        { id: string; status: string }[]
      >(Prisma.sql`
        INSERT INTO student_private.identity_requests(student_id,changes,reason) VALUES(${id}::uuid,${JSON.stringify(input.changes)}::jsonb,${input.reason}) RETURNING id,status
      `);
      return result;
    });
  }
  return { status, enroll, deactivate, reactivate, requestIdentity };
}
export const accountService = createAccountService();

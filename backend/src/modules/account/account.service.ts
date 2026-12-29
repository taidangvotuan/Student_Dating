import { type PrismaClient, type UserRole } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { disconnectPilotAccount } from '../../shared/realtime/realtime.publisher.js';

interface StatusRow {
  id: string;
  role: UserRole;
  email: string;
  emailVerified: boolean;
  accountStatus: string;
  restrictionReason: string | null;
  restrictionEndsAt: Date | null;
  deactivated: boolean;
}
export function createAccountService(
  db: PrismaClient = prisma,
  disconnect = disconnectPilotAccount
) {
  async function status(id: string) {
    const [row] = await db.$queryRaw<StatusRow[]>`
      SELECT s.id,coalesce(ur.role::text,'USER') AS role,a.email,(a.email_confirmed_at IS NOT NULL) AS "emailVerified",
        s.account_status::text AS "accountStatus",(c.deactivated_at IS NOT NULL) AS deactivated,
        restriction.reason AS "restrictionReason",restriction.ends_at AS "restrictionEndsAt"
      FROM public.students s JOIN auth.users a ON a.id=s.id LEFT JOIN public.user_roles ur ON ur.user_id=s.id
      LEFT JOIN student_private.account_controls c ON c.student_id=s.id
      LEFT JOIN LATERAL (
        SELECT reason, ends_at FROM student_private.account_sanctions
        WHERE student_id=s.id AND revoked_at IS NULL
          AND ((s.account_status='TAM_KHOA' AND action='SUSPEND')
            OR (s.account_status='KHOA_VINH_VIEN' AND action='BAN'))
        ORDER BY ends_at DESC NULLS FIRST, created_at DESC, id DESC LIMIT 1
      ) restriction ON true
      WHERE s.id=${id}::uuid
    `;
    if (!row) throw new AppError(404, 'Account not found.');
    return {
      ...row,
      // A confirmed *.edu.vn address is the student verification.
      verified: row.emailVerified,
      canReactivate:
        row.emailVerified &&
        row.deactivated &&
        row.accountStatus === 'HOAT_DONG',
    };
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
  return { status, deactivate, reactivate };
}
export const accountService = createAccountService();

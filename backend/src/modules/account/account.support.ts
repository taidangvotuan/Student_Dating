import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { assertOperator, audit } from '../admin/admin.repository.js';

const Message = z.string().trim().min(1).max(1000);
export const AccountRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('APPEAL'), message: Message }).strict(),
  z.object({ kind: z.literal('DELETION'), confirm: z.literal(true) }).strict(),
]);
export const AccountResponseSchema = z.object({ response: Message }).strict();

type Submission = z.infer<typeof AccountRequestSchema>;
interface RequestRecord {
  id: string;
  kind: Submission['kind'];
  createdAt: Date;
}
interface QueueEntry extends RequestRecord {
  studentId: string;
  message: string | null;
}

export function createAccountSupport(db: PrismaClient = prisma) {
  return {
    async rules() {
      const [entry] = await db.$queryRaw<{ communityRules: string }[]>`
        SELECT community_rules AS "communityRules"
        FROM student_private.application_settings WHERE singleton`;
      if (!entry) throw new AppError(404, 'Community rules are not available.');
      return entry;
    },

    async mine(studentId: string) {
      return db.$queryRaw<(RequestRecord & { response: string | null; closedAt: Date | null })[]>`
        SELECT DISTINCT ON (kind) id, kind, created_at AS "createdAt", response, closed_at AS "closedAt"
        FROM student_private.account_requests
        WHERE student_id=${studentId}::uuid
        ORDER BY kind, created_at DESC, id DESC`;
    },

    async submit(studentId: string, input: Submission) {
      return db.$transaction(async (tx) => {
        // Verified identity is enough for these two operations, even after a lock or deactivation.
        const [account] = await tx.$queryRaw<{ accountStatus: string; verified: boolean }[]>`
          SELECT s.account_status::text AS "accountStatus", a.email_confirmed_at IS NOT NULL AS verified
          FROM public.students s JOIN auth.users a ON a.id=s.id
          WHERE s.id=${studentId}::uuid FOR SHARE OF s`;
        if (!account?.verified)
          throw new AppError(403, 'Verify your email before submitting a request.');
        if (
          input.kind === 'APPEAL' &&
          !['TAM_KHOA', 'KHOA_VINH_VIEN'].includes(account.accountStatus)
        )
          throw new AppError(403, 'This account has no restriction to appeal.');
        const [created] = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO student_private.account_requests(student_id,kind,message)
          VALUES (${studentId}::uuid, ${input.kind}, ${input.kind === 'APPEAL' ? input.message : null})
          ON CONFLICT (student_id,kind) WHERE closed_at IS NULL DO NOTHING RETURNING id`;
        if (!created) throw new AppError(409, 'A request of this type is already pending.');
        return created;
      });
    },

    async queue(actor: string, offset: number) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const items = await tx.$queryRaw<QueueEntry[]>`
          SELECT id, student_id AS "studentId", kind, message, created_at AS "createdAt"
          FROM student_private.account_requests
          WHERE closed_at IS NULL AND student_id <> ${actor}::uuid
          ORDER BY created_at, id LIMIT 20 OFFSET ${offset}`;
        await audit(tx, actor, null, 'ACCOUNT_REQUESTS_VIEWED', { count: items.length });
        return items;
      });
    },

    async respond(actor: string, id: string, response: string) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, actor);
        const [closed] = await tx.$queryRaw<Pick<QueueEntry, 'studentId' | 'kind'>[]>`
          UPDATE student_private.account_requests
          SET response=${response}, reviewed_by=${actor}::uuid, closed_at=now()
          WHERE id=${id}::uuid AND closed_at IS NULL AND student_id <> ${actor}::uuid
          RETURNING student_id AS "studentId", kind`;
        if (!closed) throw new AppError(409, 'This request cannot be reviewed.');
        await audit(tx, actor, closed.studentId, 'ACCOUNT_REQUEST_REVIEWED', { id, kind: closed.kind });
        return { id };
      });
    },
  };
}
export const accountSupport = createAccountSupport();

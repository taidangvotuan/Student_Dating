import {
  AccountStatus,
  ReportReasonCategory,
  UserRole,
  ReportStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../shared/errors/AppError.js';
import { prisma as defaultPrisma } from '../../database/prisma.js';
import { assertOperator, audit } from '../admin/admin.repository.js';
import type { CreateReportBody, ListReportsQuery, ReviewReportBody } from './report.schemas.js';

const reportInclude = {
  evidences: { orderBy: { position: 'asc' } },
  histories: { orderBy: { processedAt: 'asc' } },
} satisfies Prisma.ReportInclude;
export type ReportRecord = Prisma.ReportGetPayload<{ include: typeof reportInclude }>;
export interface ReportRepository {
  createReport(input: {
    reporterId: string;
    reportedStudentId: string;
    reasonCategory: CreateReportBody['reasonCategory'];
    reasonNote?: string;
    context: Record<string, unknown>;
    contextFingerprint: string;
    evidenceUrls: readonly string[];
  }): Promise<ReportRecord>;
  findDuplicate(
    reporterId: string,
    reportedStudentId: string,
    contextFingerprint: string
  ): Promise<ReportRecord | undefined>;
  listReports(
    reviewerId: string,
    query: ListReportsQuery
  ): Promise<{ items: readonly ReportRecord[]; nextCursor?: string }>;
  getReport(reportId: string, reviewerId: string): Promise<ReportRecord | undefined>;
  getSnapshot(reportId: string, reviewerId: string): Promise<unknown>;
  claimReport(reportId: string, reviewerId: string): Promise<{ id: string; assignedTo: string }>;
  reviewReport(
    reportId: string,
    reviewerId: string,
    input: ReviewReportBody
  ): Promise<ReportRecord | undefined>;
  studentExists(studentId: string): Promise<boolean>;
  canReportChatContext(
    kind: 'MESSAGE' | 'CONVERSATION',
    contextId: string,
    reporterId: string,
    reportedStudentId: string
  ): Promise<boolean>;
}
export function createReportRepository(db: PrismaClient = defaultPrisma): ReportRepository {
  return {
    async createReport(input) {
      return db.$transaction(async (tx) => {
        let snapshot: Record<string, unknown> = { type: input.context.type ?? 'PROFILE' };
        if (input.context.type === 'MESSAGE') {
          const [message] = await tx.$queryRaw<
            {
              id: string;
              body: string | null;
              sentAt: Date;
              deletedAt: Date | null;
              conversationId: string;
            }[]
          >`SELECT msg.id,msg.body,msg.sent_at AS "sentAt",msg.deleted_at AS "deletedAt",msg.conversation_id AS "conversationId" FROM public.messages msg JOIN public.conversations c ON c.id=msg.conversation_id JOIN public.matches m ON m.id=c.match_id WHERE msg.id=${input.context.id}::uuid AND msg.sender_id=${input.reportedStudentId}::uuid AND ((m.student_a_id=${input.reporterId}::uuid AND m.student_b_id=${input.reportedStudentId}::uuid) OR (m.student_b_id=${input.reporterId}::uuid AND m.student_a_id=${input.reportedStudentId}::uuid)) FOR SHARE OF msg`;
          if (!message) throw new AppError(404, 'Report context not found.');
          snapshot = { ...snapshot, message };
        } else if (input.context.type === 'IMAGE') {
          // Match the review lock order before reading the asset and creating the report.
          await tx.$queryRaw`SELECT id FROM public.students WHERE id=${input.reportedStudentId}::uuid FOR KEY SHARE`;
          const [asset] = await tx.$queryRaw<
            Record<string, unknown>[]
          >`SELECT a.id,a.object_path AS "objectPath",a.content_type AS "contentType" FROM student_private.media_assets a JOIN student_private.profile_revisions r ON r.avatar_asset_id=a.id JOIN student_private.profile_settings p ON p.approved_revision_id=r.id WHERE a.id=${input.context.id ?? null}::uuid AND a.owner_id=${input.reportedStudentId}::uuid AND r.status='APPROVED' AND NOT a.moderation_hidden FOR SHARE OF a,r`;
          if (!asset) throw new AppError(404, 'Published image not found.');
          snapshot = { ...snapshot, asset };
        } else if (input.context.type === 'PROFILE' || !input.context.type) {
          const [profile] = await tx.$queryRaw<
            Record<string, unknown>[]
          >`SELECT s.display_name AS "displayName",r.id AS "revisionId",r.bio,r.avatar_asset_id AS "avatarAssetId" FROM student_private.profile_settings s LEFT JOIN student_private.profile_revisions r ON r.id=s.approved_revision_id AND r.status='APPROVED' WHERE s.student_id=${input.reportedStudentId}::uuid FOR SHARE OF s`;
          snapshot = { ...snapshot, profile: profile ?? null };
        }
        const report = await tx.report.create({
          data: {
            reporterId: input.reporterId,
            reportedStudentId: input.reportedStudentId,
            reasonCategory: input.reasonCategory as ReportReasonCategory,
            reasonNote: input.reasonNote,
            context: input.context as Prisma.InputJsonValue,
            contextFingerprint: input.contextFingerprint,
            evidences: { create: input.evidenceUrls.map((url, position) => ({ url, position })) },
          },
          include: reportInclude,
        });
        await tx.$executeRaw`INSERT INTO student_private.report_snapshots(report_id,content) VALUES(${report.id}::uuid,${JSON.stringify(snapshot)}::jsonb)`;
        return report;
      });
    },
    async findDuplicate(reporterId, reportedStudentId, contextFingerprint) {
      return (
        (await db.report.findFirst({
          where: {
            reporterId,
            reportedStudentId,
            contextFingerprint,
            status: { in: [ReportStatus.CHO_DUYET, ReportStatus.DANG_XU_LY] },
          },
          include: reportInclude,
        })) ?? undefined
      );
    },
    async listReports(reviewerId, query) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, reviewerId, ['ADMIN', 'MODERATOR']);
        const assigned = await tx.$queryRaw<
          { report_id: string }[]
        >`SELECT r.id AS report_id FROM public.reports r LEFT JOIN student_private.report_assignments a ON a.report_id=r.id
     WHERE ((${query.scope}='mine' AND a.reviewer_id=${reviewerId}::uuid) OR (${query.scope}='unassigned' AND a.report_id IS NULL))
      AND r.reporter_id<>${reviewerId}::uuid AND r.reported_student_id<>${reviewerId}::uuid
      AND ((${query.status ?? null}::text IS NULL AND r.status::text IN('CHO_DUYET','DANG_XU_LY')) OR r.status::text=${query.status ?? null})
      AND (${query.cursor ?? null}::uuid IS NULL OR (r.created_at,r.id)>(SELECT c.created_at,c.id FROM public.reports c WHERE c.id=${query.cursor ?? null}::uuid))
     ORDER BY r.created_at,r.id LIMIT ${query.limit + 1} FOR SHARE OF r`;
        const allowed = await tx.$queryRaw<
          { report_id: string }[]
        >`SELECT r.id AS report_id FROM public.reports r LEFT JOIN student_private.report_assignments a ON a.report_id=r.id WHERE r.id=ANY(${assigned.map((row) => row.report_id)}::uuid[]) AND ((${query.scope}='mine' AND a.reviewer_id=${reviewerId}::uuid) OR (${query.scope}='unassigned' AND a.report_id IS NULL))`;
        const records = await tx.report.findMany({
          where: { id: { in: allowed.map((row) => row.report_id) } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: reportInclude,
        });
        const items = records.slice(0, query.limit);
        return {
          items,
          nextCursor: records.length > query.limit ? items[items.length - 1].id : undefined,
        };
      });
    },
    async getReport(reportId, reviewerId) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, reviewerId, ['ADMIN', 'MODERATOR']);
        await tx.$queryRaw`SELECT id FROM public.reports WHERE id=${reportId}::uuid FOR SHARE`;
        const assigned =
          await tx.$queryRaw`SELECT a.report_id FROM student_private.report_assignments a JOIN public.reports r ON r.id=a.report_id WHERE a.report_id=${reportId}::uuid AND a.reviewer_id=${reviewerId}::uuid AND r.reporter_id<>${reviewerId}::uuid AND r.reported_student_id<>${reviewerId}::uuid`;
        if (!Array.isArray(assigned) || !assigned.length)
          throw new AppError(403, 'Claim this report before accessing its evidence.');
        return (
          (await tx.report.findUnique({ where: { id: reportId }, include: reportInclude })) ??
          undefined
        );
      });
    },
    async getSnapshot(reportId, reviewerId) {
      const [snapshot] = await db.$queryRaw<
        { content: unknown }[]
      >`SELECT s.content FROM student_private.report_snapshots s JOIN student_private.report_assignments a ON a.report_id=s.report_id JOIN public.reports r ON r.id=s.report_id WHERE s.report_id=${reportId}::uuid AND a.reviewer_id=${reviewerId}::uuid AND r.reporter_id<>${reviewerId}::uuid AND r.reported_student_id<>${reviewerId}::uuid`;
      return snapshot?.content ?? null;
    },
    async claimReport(reportId, reviewerId) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, reviewerId, ['ADMIN', 'MODERATOR']);
        const [r] = await tx.$queryRaw<
          { reporter_id: string; reported_student_id: string; status: string }[]
        >`SELECT reporter_id,reported_student_id,status FROM public.reports WHERE id=${reportId}::uuid FOR UPDATE`;
        if (!r) throw new AppError(404, 'Report not found.');
        if (r.reporter_id === reviewerId || r.reported_student_id === reviewerId)
          throw new AppError(403, 'Cannot review a report involving yourself.');
        if (!['CHO_DUYET', 'DANG_XU_LY'].includes(r.status))
          throw new AppError(409, 'Report already reviewed.');
        const [assigned] = await tx.$queryRaw<
          { reviewer_id: string }[]
        >`SELECT reviewer_id FROM student_private.report_assignments WHERE report_id=${reportId}::uuid`;
        if (assigned && assigned.reviewer_id !== reviewerId)
          throw new AppError(409, 'Another reviewer already claimed this report.');
        await tx.$executeRaw`INSERT INTO student_private.report_assignments(report_id,reviewer_id,assigned_by) VALUES(${reportId}::uuid,${reviewerId}::uuid,${reviewerId}::uuid) ON CONFLICT DO NOTHING`;
        await audit(tx, reviewerId, r.reported_student_id, 'REPORT_CLAIMED', { reportId });
        return { id: reportId, assignedTo: reviewerId };
      });
    },
    async reviewReport(reportId, reviewerId, input) {
      return db.$transaction(async (tx) => {
        await assertOperator(tx, reviewerId, ['ADMIN', 'MODERATOR']);
        const [lock] = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM public.reports WHERE id=${reportId}::uuid FOR UPDATE`;
        if (!lock) return undefined;
        const current = await tx.report.findUnique({
          where: { id: reportId },
          include: reportInclude,
        });
        if (!current) return undefined;
        const [assigned] = await tx.$queryRaw<
          { reviewer_id: string }[]
        >`SELECT reviewer_id FROM student_private.report_assignments WHERE report_id=${reportId}::uuid`;
        if (
          !assigned ||
          assigned.reviewer_id !== reviewerId ||
          current.reporterId === reviewerId ||
          current.reportedStudentId === reviewerId
        )
          throw new AppError(403, 'Only the assigned, unrelated reviewer can decide this report.');
        if (
          ![ReportStatus.CHO_DUYET, ReportStatus.DANG_XU_LY].includes(
            current.status as 'CHO_DUYET' | 'DANG_XU_LY'
          ) ||
          current.updatedAt.toISOString() !== input.version
        )
          return undefined;
        const action = input.moderationAction;
        if (action && action !== 'CLOSE') {
          await tx.$queryRaw`SELECT id FROM public.students WHERE id=${current.reportedStudentId}::uuid FOR UPDATE`;
          const [target] = await tx.$queryRaw<
            { role: string; account_status: string }[]
          >`SELECT coalesce(r.role::text,'USER') role,s.account_status::text FROM public.students s LEFT JOIN public.user_roles r ON r.user_id=s.id WHERE s.id=${current.reportedStudentId}::uuid FOR UPDATE OF s`;
          if (!target || target.role !== UserRole.USER)
            throw new AppError(409, 'Staff accounts require administrative role review first.');
          if (action === 'SUSPEND' || action === 'BAN') {
            if (action === 'SUSPEND' && (!input.endsAt || Date.parse(input.endsAt) <= Date.now()))
              throw new AppError(422, 'Suspension requires a future expiration.');
            if (action === 'SUSPEND' && target.account_status === AccountStatus.KHOA_VINH_VIEN)
              throw new AppError(409, 'A permanent ban cannot be replaced by suspension.');
            await tx.student.update({
              where: { id: current.reportedStudentId },
              data: {
                accountStatus:
                  action === 'BAN' ? AccountStatus.KHOA_VINH_VIEN : AccountStatus.TAM_KHOA,
              },
            });
          }
          if (action === 'HIDE_CONTENT') {
            const context = current.context as Record<string, unknown>;
            if (context?.type === 'MESSAGE' && typeof context.id === 'string')
              await tx.message.updateMany({
                where: { id: context.id, senderId: current.reportedStudentId },
                data: { body: null, status: 'DA_XOA', deletedAt: new Date() },
              });
            else if (context?.type === 'IMAGE') {
              const assetId = z.uuid().safeParse(context.id);
              if (!assetId.success) throw new AppError(422, 'The report has no valid image to hide.');
              const affected = await tx.$executeRaw`UPDATE student_private.media_assets SET moderation_hidden=true WHERE id=${assetId.data}::uuid AND owner_id=${current.reportedStudentId}::uuid`;
              if (!affected) throw new AppError(422, 'The reported image is no longer available.');
            } else if (!context?.type || context.type === 'PROFILE')
              await tx.$executeRaw`UPDATE student_private.profile_settings SET moderation_hidden=true WHERE student_id=${current.reportedStudentId}::uuid`;
            else throw new AppError(422, 'This report context has no content that can be hidden.');
          }
          await tx.notification.create({
            data: {
              type: 'BAO_CAO_CAP_NHAT',
              metadata: {
                recipientKind: 'SUBJECT',
                moderationAction: action,
                reason: input.decision ?? input.note ?? 'Moderation decision',
                endsAt: input.endsAt ?? null,
              },
              recipients: { create: { recipientId: current.reportedStudentId } },
            },
          });
          await tx.$executeRaw`INSERT INTO student_private.account_sanctions(student_id,actor_id,report_id,action,reason,ends_at) VALUES(${current.reportedStudentId}::uuid,${reviewerId}::uuid,${reportId}::uuid,${action},${input.decision ?? input.note ?? 'Moderation decision'},${input.endsAt ?? null}::timestamptz)`;
        }
        await tx.report.update({ where: { id: reportId }, data: { status: input.status } });
        await tx.reportHistory.create({
          data: {
            reportId,
            reviewerId,
            fromStatus: current.status,
            toStatus: input.status,
            decision: input.decision,
            action,
            note: input.note,
          },
        });
        await audit(tx, reviewerId, current.reportedStudentId, 'REPORT_REVIEWED', {
          reportId,
          from: current.status,
          to: input.status,
          action,
          reason: input.decision ?? input.note,
          endsAt: input.endsAt,
        });
        return (
          (await tx.report.findUnique({ where: { id: reportId }, include: reportInclude })) ??
          undefined
        );
      });
    },
    async canReportChatContext(kind, contextId, reporterId, reportedStudentId) {
      const match = {
        OR: [
          { studentAId: reporterId, studentBId: reportedStudentId },
          { studentAId: reportedStudentId, studentBId: reporterId },
        ],
      };
      if (kind === 'CONVERSATION')
        return (
          (await db.conversation.findFirst({
            where: { id: contextId, match },
            select: { id: true },
          })) !== null
        );
      return (
        (await db.message.findFirst({
          where: { id: contextId, senderId: reportedStudentId, conversation: { match } },
          select: { id: true },
        })) !== null
      );
    },
    async studentExists(studentId) {
      return (
        (await db.student.findUnique({ where: { id: studentId }, select: { id: true } })) !== null
      );
    },
  };
}
export const reportRepository = createReportRepository();

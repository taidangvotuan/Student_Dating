import {
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  MessageStatus,
  ReportReasonCategory,
  ReportStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';
import {
  applySanctionInTransaction,
  type SanctionResult,
} from '../account-policy/account-policy.repository.js';
import type {
  CreateReportBody,
  ListReportsQuery,
  ReviewReportBody,
} from './report.schemas.js';

const reportInclude = {
  evidences: {
    orderBy: { position: 'asc' },
  },
  histories: {
    orderBy: { processedAt: 'asc' },
  },
  bienPhap: {
    orderBy: { createdAt: 'asc' },
    select: { id: true, bienPhap: true, khoaDen: true, noiDungBiAn: true, lyDo: true, createdAt: true },
  },
} satisfies Prisma.ReportInclude;

export type ReportRecord = Prisma.ReportGetPayload<{
  include: typeof reportInclude;
}>;

export type ReportContext = NonNullable<CreateReportBody['context']>;

/** M6: kết quả xác minh context.id; snapshot lưu vào reports.noi_dung_chup. */
export type ContextSnapshotResult =
  | { readonly kind: 'ok'; readonly snapshot: Record<string, unknown> | null }
  | { readonly kind: 'invalid'; readonly message: string };

export type ClaimResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'terminal' }
  | { readonly kind: 'assigned-to-other' }
  | { readonly kind: 'claimed'; readonly report: ReportRecord; readonly alreadyMine: boolean };

export type ReviewResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'terminal' }
  | { readonly kind: 'assigned-to-other' }
  | { readonly kind: 'already-processing' }
  | {
      readonly kind: 'reviewed';
      readonly report: ReportRecord;
      readonly sanction: SanctionResult | null;
    };

export interface ReportRepository {
  createReport(input: {
    reporterId: string;
    reportedStudentId: string;
    reasonCategory: CreateReportBody['reasonCategory'];
    reasonNote?: string;
    context: Record<string, unknown>;
    contextFingerprint: string;
    snapshot: Record<string, unknown> | null;
    evidencePaths: readonly string[];
  }): Promise<ReportRecord>;
  findDuplicate(
    reporterId: string,
    reportedStudentId: string,
    contextFingerprint: string
  ): Promise<ReportRecord | undefined>;
  /** M6 / SEQ-25: context.id phải thuộc người bị báo cáo và người báo cáo nhìn thấy được. */
  captureContext(
    reporterId: string,
    reportedStudentId: string,
    context: ReportContext
  ): Promise<ContextSnapshotResult>;
  listReports(
    filter: {
      status: ListReportsQuery['status'];
      assigned: ListReportsQuery['assigned'];
      moderatorId: string;
    },
    limit: number,
    cursor?: string
  ): Promise<{ items: readonly ReportRecord[]; nextCursor?: string }>;
  getReport(reportId: string): Promise<ReportRecord | undefined>;
  /** M7 / SEQ-26 bước 2: kiểm duyệt viên tự nhận báo cáo (CHO_DUYET → DANG_XU_LY). */
  claimReport(reportId: string, moderatorId: string): Promise<ClaimResult>;
  /**
   * C3, M6, M8 / SEQ-26 / Constraint-07: cập nhật báo cáo, áp dụng biện pháp, ghi
   * report_histories và lich_su_xu_ly trong một transaction.
   */
  reviewReport(
    reportId: string,
    reviewerId: string,
    input: ReviewReportBody
  ): Promise<ReviewResult>;
  studentExists(studentId: string): Promise<boolean>;
}

const ACTIVE_STATUSES: readonly ReportStatus[] = [ReportStatus.CHO_DUYET, ReportStatus.DANG_XU_LY];

/** Số tin nhắn gần nhất được chụp lại khi báo cáo cả hội thoại. */
const CONVERSATION_SNAPSHOT_LIMIT = 20;

export function createReportRepository(
  db: PrismaClient = defaultPrisma
): ReportRepository {
  async function lockReport(transaction: Prisma.TransactionClient, reportId: string) {
    const rows = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id FROM public.reports WHERE id = ${reportId}::uuid FOR UPDATE
    `;
    if (rows.length === 0) return null;
    return transaction.report.findUniqueOrThrow({
      where: { id: reportId },
      select: { status: true, assigneeId: true, reportedStudentId: true },
    });
  }

  return {
    async createReport(input) {
      return db.report.create({
        data: {
          reporterId: input.reporterId,
          reportedStudentId: input.reportedStudentId,
          reasonCategory: input.reasonCategory as ReportReasonCategory,
          reasonNote: input.reasonNote,
          context: input.context as Prisma.InputJsonValue,
          contextFingerprint: input.contextFingerprint,
          ...(input.snapshot && { noiDungChup: input.snapshot as Prisma.InputJsonValue }),
          evidences: {
            create: input.evidencePaths.map((duongDan, position) => ({ duongDan, position })),
          },
        },
        include: reportInclude,
      });
    },

    async findDuplicate(reporterId, reportedStudentId, contextFingerprint) {
      return (await db.report.findFirst({
        where: {
          reporterId,
          reportedStudentId,
          contextFingerprint,
          status: { in: [...ACTIVE_STATUSES] },
        },
        include: reportInclude,
      })) ?? undefined;
    },

    async captureContext(reporterId, reportedStudentId, context) {
      const capturedAt = new Date().toISOString();
      const participantFilter = {
        OR: [
          { studentAId: reporterId, studentBId: reportedStudentId },
          { studentAId: reportedStudentId, studentBId: reporterId },
        ],
      } satisfies Prisma.MatchWhereInput;

      switch (context.type) {
        case 'PROFILE': {
          if (context.id && context.id !== reportedStudentId) {
            return { kind: 'invalid', message: 'context.id must be the reported student profile.' };
          }
          const profile = await db.profile.findUnique({
            where: { studentId: reportedStudentId },
            select: { fullName: true, bio: true, connectionGoal: true, faculty: true, cohort: true },
          });
          if (!profile) return { kind: 'invalid', message: 'Reported profile not found.' };
          return { kind: 'ok', snapshot: { type: 'PROFILE', id: reportedStudentId, ...profile, capturedAt } };
        }
        case 'PHOTO': {
          const photo = await db.anhHoSo.findFirst({
            where: { id: context.id, studentId: reportedStudentId },
            select: { id: true, duongDan: true, trangThaiDuyet: true },
          });
          if (!photo) return { kind: 'invalid', message: 'The photo does not belong to the reported student.' };
          return { kind: 'ok', snapshot: { type: 'PHOTO', ...photo, capturedAt } };
        }
        case 'MESSAGE': {
          const message = await db.message.findFirst({
            where: {
              id: context.id,
              senderId: reportedStudentId,
              conversation: { match: { is: participantFilter } },
            },
            select: { id: true, conversationId: true, body: true, status: true, sentAt: true },
          });
          if (!message) {
            return {
              kind: 'invalid',
              message: 'The message was not sent to you by the reported student.',
            };
          }
          return {
            kind: 'ok',
            snapshot: {
              type: 'MESSAGE',
              ...message,
              body: message.status === MessageStatus.DA_GUI ? message.body : null,
              sentAt: message.sentAt.toISOString(),
              capturedAt,
            },
          };
        }
        case 'CONVERSATION': {
          const conversation = await db.conversation.findFirst({
            where: { id: context.id, match: { is: participantFilter } },
            select: {
              id: true,
              matchId: true,
              status: true,
              messages: {
                where: { status: MessageStatus.DA_GUI },
                orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
                take: CONVERSATION_SNAPSHOT_LIMIT,
                select: { id: true, senderId: true, body: true, sentAt: true },
              },
            },
          });
          if (!conversation) {
            return { kind: 'invalid', message: 'The conversation is not between you and the reported student.' };
          }
          return {
            kind: 'ok',
            snapshot: {
              type: 'CONVERSATION',
              id: conversation.id,
              matchId: conversation.matchId,
              status: conversation.status,
              messages: conversation.messages
                .map((message) => ({ ...message, sentAt: message.sentAt.toISOString() }))
                .reverse(),
              capturedAt,
            },
          };
        }
        case 'MATCH': {
          const match = await db.match.findFirst({
            where: { id: context.id, ...participantFilter },
            select: { id: true, status: true, createdAt: true },
          });
          if (!match) return { kind: 'invalid', message: 'The match is not between you and the reported student.' };
          return {
            kind: 'ok',
            snapshot: { type: 'MATCH', ...match, createdAt: match.createdAt.toISOString(), capturedAt },
          };
        }
        case 'INTERACTION':
        case 'OTHER':
          return { kind: 'ok', snapshot: null };
      }
    },

    async listReports(filter, limit, cursor) {
      const assigneeFilter: Prisma.ReportWhereInput =
        filter.assigned === 'me'
          ? { assigneeId: filter.moderatorId }
          : filter.assigned === 'unassigned'
            ? { assigneeId: null }
            : {};
      const records = await db.report.findMany({
        where: {
          status: filter.status ?? { in: [...ACTIVE_STATUSES] },
          ...assigneeFilter,
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: reportInclude,
      });
      const hasMore = records.length > limit;
      const items = hasMore ? records.slice(0, limit) : records;
      return {
        items,
        nextCursor: hasMore ? items[items.length - 1].id : undefined,
      };
    },

    async getReport(reportId) {
      return (await db.report.findUnique({
        where: { id: reportId },
        include: reportInclude,
      })) ?? undefined;
    },

    async claimReport(reportId, moderatorId) {
      return db.$transaction(async (transaction) => {
        const current = await lockReport(transaction, reportId);
        if (!current) return { kind: 'not-found' } as const;
        if (!ACTIVE_STATUSES.includes(current.status)) return { kind: 'terminal' } as const;
        if (current.assigneeId && current.assigneeId !== moderatorId) {
          return { kind: 'assigned-to-other' } as const;
        }

        const alreadyMine = current.assigneeId === moderatorId;
        if (!alreadyMine) {
          await transaction.report.update({
            where: { id: reportId },
            data: { status: ReportStatus.DANG_XU_LY, assigneeId: moderatorId },
          });
          await transaction.reportHistory.create({
            data: {
              reportId,
              reviewerId: moderatorId,
              fromStatus: current.status,
              toStatus: ReportStatus.DANG_XU_LY,
              action: 'NHAN_XU_LY',
            },
          });
          await recordLichSuXuLy(transaction, {
            nguoiThucHienId: moderatorId,
            loaiDoiTuong: LoaiDoiTuongXuLy.BAO_CAO,
            doiTuongId: reportId,
            sinhVienLienQuanId: current.reportedStudentId,
            hanhDong: HanhDongXuLy.NHAN_XU_LY_BAO_CAO,
            giaTriCu: { status: current.status, assigneeId: current.assigneeId },
            giaTriMoi: { status: ReportStatus.DANG_XU_LY, assigneeId: moderatorId },
            lyDo: null,
          });
        }

        const report = await transaction.report.findUniqueOrThrow({
          where: { id: reportId },
          include: reportInclude,
        });
        return { kind: 'claimed', report, alreadyMine } as const;
      });
    },

    async reviewReport(reportId, reviewerId, input) {
      return db.$transaction(async (transaction) => {
        const current = await lockReport(transaction, reportId);
        if (!current) return { kind: 'not-found' } as const;
        if (!ACTIVE_STATUSES.includes(current.status)) return { kind: 'terminal' } as const;
        // M7: báo cáo đã có người nhận thì chỉ người đó xử lý tiếp.
        if (current.assigneeId && current.assigneeId !== reviewerId) {
          return { kind: 'assigned-to-other' } as const;
        }
        if (current.status === ReportStatus.DANG_XU_LY && input.status === ReportStatus.DANG_XU_LY) {
          return { kind: 'already-processing' } as const;
        }

        // C3 / SEQ-26 bước 14: biện pháp chạy trong cùng transaction với cập nhật báo cáo.
        const sanction =
          input.status === ReportStatus.DA_XU_LY && input.sanction
            ? await applySanctionInTransaction(transaction, {
                actorId: reviewerId,
                studentId: current.reportedStudentId,
                bienPhap: input.sanction.bienPhap,
                khoaDen: input.sanction.khoaDen,
                noiDungBiAn: input.sanction.noiDungBiAn,
                reportId,
                lyDo: input.decision ?? input.note ?? 'Vi phạm quy định cộng đồng.',
              })
            : null;

        await transaction.report.update({
          where: { id: reportId },
          data: { status: input.status, assigneeId: reviewerId },
        });

        await transaction.reportHistory.create({
          data: {
            reportId,
            reviewerId,
            fromStatus: current.status,
            toStatus: input.status,
            decision: input.decision,
            action: sanction?.bienPhap ?? null,
            note: input.note,
          },
        });

        // Constraint-07 / SEQ-26 bước 17: nhật ký xử lý dùng chung, cùng transaction.
        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: reviewerId,
          loaiDoiTuong: LoaiDoiTuongXuLy.BAO_CAO,
          doiTuongId: reportId,
          sinhVienLienQuanId: current.reportedStudentId,
          hanhDong: HanhDongXuLy.XU_LY_BAO_CAO,
          giaTriCu: { status: current.status },
          giaTriMoi: {
            status: input.status,
            ...(input.decision !== undefined && { decision: input.decision }),
            ...(sanction && { bienPhap: sanction.bienPhap }),
          },
          lyDo: input.note ?? null,
        });

        const report = await transaction.report.findUniqueOrThrow({
          where: { id: reportId },
          include: reportInclude,
        });
        return { kind: 'reviewed', report, sanction } as const;
      });
    },

    async studentExists(studentId) {
      const student = await db.student.findUnique({
        where: { id: studentId },
        select: { id: true },
      });
      return student !== null;
    },
  };
}

export const reportRepository = createReportRepository();

import { createHash } from 'node:crypto';
import {
  Prisma,
} from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  reportEventBus,
  type ReportEvents,
} from '../../shared/events/report.events.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  MEDIA_BUCKET,
  MEDIA_READ_URL_EXPIRES_IN_SECONDS,
  PRIVATE_DOCUMENTS_BUCKET,
  PRIVATE_READ_URL_EXPIRES_IN_SECONDS,
  isOwnedPath,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import { PRIVATE_FOLDERS } from '../media/media.service.js';
import {
  afterSanctionCommitted,
  type AccountPolicyService,
} from '../account-policy/account-policy.service.js';
import {
  reportRepository,
  type ReportRecord,
  type ReportRepository,
} from './report.repository.js';
import type {
  CreateReportBody,
  ListReportsQuery,
  ReviewReportBody,
} from './report.schemas.js';

function normalizeContext(context: CreateReportBody['context']): Record<string, unknown> {
  if (!context) return {};
  return {
    type: context.type,
    ...(context.id ? { id: context.id } : {}),
    ...(context.metadata ? { metadata: context.metadata } : {}),
  };
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function getContextFingerprint(context: Record<string, unknown>): string {
  return createHash('sha256').update(stableSerialize(context)).digest('hex');
}

/** Bản rút gọn cho danh sách và cho người báo cáo: không chứa bằng chứng hay ảnh chụp. */
function toReportSummary(record: ReportRecord) {
  return {
    id: record.id,
    reporterId: record.reporterId,
    reportedStudentId: record.reportedStudentId,
    reasonCategory: record.reasonCategory,
    reasonNote: record.reasonNote,
    context: record.context,
    status: record.status,
    assigneeId: record.assigneeId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    evidenceCount: record.evidences.length,
    history: record.histories.map((history) => ({
      id: history.id,
      reviewerId: history.reviewerId,
      fromStatus: history.fromStatus,
      toStatus: history.toStatus,
      decision: history.decision,
      action: history.action,
      note: history.note,
      processedAt: history.processedAt,
    })),
    sanctions: record.bienPhap,
  };
}

export interface ReportServiceDependencies {
  readonly storage: Pick<MediaStorage, 'objectExists' | 'createSignedReadUrls'>;
  readonly accountPolicy: Pick<AccountPolicyService, 'afterSanctionCommitted'>;
}

export function createReportService(
  repository: ReportRepository = reportRepository,
  eventBus: EventBus<ReportEvents> = reportEventBus,
  dependencies: ReportServiceDependencies = {
    storage: mediaStorage,
    accountPolicy: { afterSanctionCommitted },
  }
) {
  // M17 / SEQ-25: bằng chứng phải là file đã tải vào thư mục bang-chung của người báo cáo.
  async function assertEvidenceOwned(reporterId: string, paths: readonly string[]) {
    for (const path of paths) {
      if (!isOwnedPath(path, reporterId, PRIVATE_FOLDERS.BANG_CHUNG)) {
        throw new AppError(
          422,
          'Evidence must be uploaded to your own evidence folder.',
          'FILE_PATH_NOT_OWNED'
        );
      }
      if (!(await dependencies.storage.objectExists(PRIVATE_DOCUMENTS_BUCKET, path))) {
        throw new AppError(422, 'An evidence file was not found.', 'FILE_NOT_FOUND');
      }
    }
  }

  // M6 / M17 / SEQ-26 bước 8: chi tiết cho kiểm duyệt viên kèm ảnh chụp và URL ngắn hạn.
  async function toReportDetail(record: ReportRecord) {
    const evidencePaths = record.evidences
      .map((evidence) => evidence.duongDan)
      .filter((path): path is string => path !== null);
    const evidenceUrls = await dependencies.storage.createSignedReadUrls(
      PRIVATE_DOCUMENTS_BUCKET,
      evidencePaths,
      PRIVATE_READ_URL_EXPIRES_IN_SECONDS
    );

    const snapshot = (record.noiDungChup ?? null) as Record<string, unknown> | null;
    let snapshotPhotoUrl: string | null = null;
    if (snapshot?.type === 'PHOTO' && typeof snapshot.duongDan === 'string') {
      const urls = await dependencies.storage.createSignedReadUrls(
        MEDIA_BUCKET,
        [snapshot.duongDan],
        MEDIA_READ_URL_EXPIRES_IN_SECONDS
      );
      snapshotPhotoUrl = urls.get(snapshot.duongDan) ?? null;
    }

    return {
      ...toReportSummary(record),
      evidences: record.evidences.map((evidence) => ({
        position: evidence.position,
        // Dữ liệu cũ dùng URL ngoài; bản ghi mới dùng đường dẫn trong kho riêng tư.
        url: evidence.duongDan ? evidenceUrls.get(evidence.duongDan) ?? null : evidence.url,
      })),
      snapshot: snapshot && { ...snapshot, ...(snapshotPhotoUrl && { url: snapshotPhotoUrl }) },
    };
  }

  return {
    async createReport(reporterId: string, input: CreateReportBody) {
      if (reporterId === input.reportedStudentId) {
        throw new AppError(409, 'You cannot report yourself.', 'SELF_REPORT');
      }
      if (!(await repository.studentExists(input.reportedStudentId))) {
        throw new AppError(404, 'Reported user not found.', 'USER_NOT_FOUND');
      }

      await assertEvidenceOwned(reporterId, input.evidencePaths);

      let snapshot: Record<string, unknown> | null = null;
      if (input.context) {
        const captured = await repository.captureContext(reporterId, input.reportedStudentId, input.context);
        if (captured.kind === 'invalid') {
          throw new AppError(422, captured.message, 'REPORT_CONTEXT_INVALID');
        }
        snapshot = captured.snapshot;
      }

      const context = normalizeContext(input.context);
      const contextFingerprint = getContextFingerprint(context);
      const duplicate = await repository.findDuplicate(
        reporterId,
        input.reportedStudentId,
        contextFingerprint
      );
      if (duplicate) {
        throw new AppError(409, 'A matching report is already being reviewed.', 'REPORT_DUPLICATE');
      }

      try {
        const report = await repository.createReport({
          reporterId,
          reportedStudentId: input.reportedStudentId,
          reasonCategory: input.reasonCategory,
          reasonNote: input.reasonNote,
          context,
          contextFingerprint,
          snapshot,
          evidencePaths: input.evidencePaths,
        });

        logger.info('[Report Service] Create report success', {
          action: 'report.created',
          reportId: report.id,
          reporterId,
          reportedStudentId: input.reportedStudentId,
        });
        eventBus.publish('report.submitted', {
          reportId: report.id,
          reporterId,
        });
        return toReportSummary(report);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new AppError(409, 'A matching report is already being reviewed.', 'REPORT_DUPLICATE');
        }
        throw error;
      }
    },

    async listReports(moderatorId: string, query: ListReportsQuery) {
      const result = await repository.listReports(
        { status: query.status, assigned: query.assigned, moderatorId },
        query.limit,
        query.cursor
      );
      return {
        items: result.items.map(toReportSummary),
        nextCursor: result.nextCursor,
      };
    },

    async getReport(reportId: string) {
      const report = await repository.getReport(reportId);
      if (!report) throw new AppError(404, 'Report not found.', 'REPORT_NOT_FOUND');
      return toReportDetail(report);
    },

    // M7 / SEQ-26 bước 2.
    async claimReport(moderatorId: string, reportId: string) {
      const result = await repository.claimReport(reportId, moderatorId);
      switch (result.kind) {
        case 'not-found':
          throw new AppError(404, 'Report not found.', 'REPORT_NOT_FOUND');
        case 'terminal':
          throw new AppError(409, 'Only active reports can be claimed.', 'REPORT_CLOSED');
        case 'assigned-to-other':
          throw new AppError(409, 'The report is assigned to another moderator.', 'REPORT_ASSIGNED_TO_OTHER');
        case 'claimed':
          break;
      }
      if (!result.alreadyMine) {
        logger.info('[Report Service] Claim report success', {
          action: 'report.claimed',
          reportId,
          moderatorId,
        });
        eventBus.publish('report.reviewed', {
          reportId,
          reporterId: result.report.reporterId,
          reviewerId: moderatorId,
          status: result.report.status,
        });
      }
      return toReportSummary(result.report);
    },

    // C3, M6, M8 / SEQ-26.
    async reviewReport(
      reviewerId: string,
      reportId: string,
      input: ReviewReportBody
    ) {
      const result = await repository.reviewReport(reportId, reviewerId, input);
      switch (result.kind) {
        case 'not-found':
          throw new AppError(404, 'Report not found.', 'REPORT_NOT_FOUND');
        case 'terminal':
          throw new AppError(409, 'Only active reports can be reviewed.', 'REPORT_CLOSED');
        case 'assigned-to-other':
          throw new AppError(409, 'The report is assigned to another moderator.', 'REPORT_ASSIGNED_TO_OTHER');
        case 'already-processing':
          throw new AppError(409, 'The report is already being processed.', 'REPORT_ALREADY_PROCESSING');
        case 'reviewed':
          break;
      }

      if (result.sanction) {
        // Sau commit: xóa cache, ngắt socket, thông báo người bị xử lý (M8).
        await dependencies.accountPolicy.afterSanctionCommitted(result.sanction, reportId);
      }

      logger.info('[Report Service] Review report success', {
        action: 'report.reviewed',
        reportId,
        reviewerId,
        status: input.status,
        bienPhap: result.sanction?.bienPhap ?? null,
      });
      eventBus.publish('report.reviewed', {
        reportId,
        reporterId: result.report.reporterId,
        reviewerId,
        status: result.report.status,
      });
      return toReportSummary(result.report);
    },
  };
}

const reportService = createReportService();

export const createReport = reportService.createReport;
export const listReports = reportService.listReports;
export const getReport = reportService.getReport;
export const claimReport = reportService.claimReport;
export const reviewReport = reportService.reviewReport;


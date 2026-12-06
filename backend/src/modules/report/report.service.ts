import { createHash } from 'node:crypto';
import { Prisma, ReportStatus, type ReportReasonCategory } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { publishRealtimeEvent } from '../../shared/realtime/realtime.publisher.js';
import { logger } from '../../shared/logger/logger.js';
import { reportEventBus, type ReportEvents } from '../../shared/events/report.events.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import { reportRepository, type ReportRecord, type ReportRepository } from './report.repository.js';
import type { CreateReportBody, ListReportsQuery, ReviewReportBody } from './report.schemas.js';

function normalizeContext(context: CreateReportBody['context']): Record<string, unknown> {
  if (!context) return {};
  return {
    type: context.type,
    ...(context.id ? { id: context.id } : {}),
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

function toReportResponse(record: ReportRecord) {
  return {
    id: record.id,
    reporterId: record.reporterId,
    reportedStudentId: record.reportedStudentId,
    reasonCategory: record.reasonCategory,
    reasonNote: record.reasonNote,
    context: record.context,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    evidenceUrls: record.evidences.map((evidence) => evidence.url),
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
  };
}

export function createReportService(
  repository: ReportRepository = reportRepository,
  eventBus: EventBus<ReportEvents> = reportEventBus
) {
  return {
    async createReport(reporterId: string, input: CreateReportBody) {
      if (reporterId === input.reportedStudentId) {
        throw new AppError(409, 'You cannot report yourself.');
      }
      if (!(await repository.studentExists(input.reportedStudentId))) {
        throw new AppError(404, 'Reported user not found.');
      }

      const contextType = input.context?.type;
      if (contextType === 'MESSAGE' || contextType === 'CONVERSATION') {
        const contextId = input.context?.id;
        if (
          !contextId ||
          !(await repository.canReportChatContext(
            contextType,
            contextId,
            reporterId,
            input.reportedStudentId
          ))
        ) {
          throw new AppError(404, 'Report context not found.');
        }
      }

      const context = normalizeContext(input.context);
      const contextFingerprint = getContextFingerprint(context);
      const duplicate = await repository.findDuplicate(
        reporterId,
        input.reportedStudentId,
        contextFingerprint
      );
      if (duplicate) {
        throw new AppError(409, 'A matching report is already being reviewed.');
      }

      try {
        const report = await repository.createReport({
          reporterId,
          reportedStudentId: input.reportedStudentId,
          reasonCategory: input.reasonCategory,
          reasonNote: input.reasonNote,
          context,
          contextFingerprint,
          evidenceUrls: input.evidenceUrls ?? [],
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
        return toReportResponse(report);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError(409, 'A matching report is already being reviewed.');
        }
        throw error;
      }
    },

    async listReports(reviewerId: string, query: ListReportsQuery) {
      const result = await repository.listReports(reviewerId, query);
      return {
        items: result.items.map((record) =>
          query.scope === 'unassigned'
            ? {
                id: record.id,
                reasonCategory: record.reasonCategory,
                status: record.status,
                createdAt: record.createdAt,
                updatedAt: record.updatedAt,
              }
            : toReportResponse(record)
        ),
        nextCursor: result.nextCursor,
      };
    },

    async claimReport(reviewerId: string, reportId: string) {
      return repository.claimReport(reportId, reviewerId);
    },

    async getReport(reviewerId: string, reportId: string) {
      const report = await repository.getReport(reportId, reviewerId);
      if (!report) throw new AppError(404, 'Report not found.');
      const snapshot = await repository.getSnapshot(reportId, reviewerId);
      return { ...toReportResponse(report), snapshot };
    },

    async reviewReport(reviewerId: string, reportId: string, input: ReviewReportBody) {
      const report = await repository.getReport(reportId, reviewerId);
      if (!report) throw new AppError(404, 'Report not found.');
      if (report.reporterId === reviewerId || report.reportedStudentId === reviewerId) {
        throw new AppError(403, 'Cannot review a report involving yourself.');
      }
      if (report.status !== ReportStatus.CHO_DUYET && report.status !== ReportStatus.DANG_XU_LY) {
        throw new AppError(409, 'Only active reports can be reviewed.');
      }
      if (report.status === ReportStatus.DANG_XU_LY && input.status === ReportStatus.DANG_XU_LY) {
        throw new AppError(409, 'The report is already being processed.');
      }

      const reviewed = await repository.reviewReport(reportId, reviewerId, input);
      if (!reviewed) throw new AppError(409, 'The report changed before it was reviewed.');

      if (input.moderationAction === 'HIDE_CONTENT') {
        const snapshot = await repository.getSnapshot(reportId, reviewerId);
        if (snapshot && typeof snapshot === 'object' && 'message' in snapshot) {
          const message = snapshot.message;
          if (
            message &&
            typeof message === 'object' &&
            'id' in message &&
            'conversationId' in message &&
            typeof message.id === 'string' &&
            typeof message.conversationId === 'string'
          ) {
            try {
              publishRealtimeEvent([reviewed.reporterId, reviewed.reportedStudentId], {
                name: 'chat.message.deleted',
                payload: {
                  messageId: message.id,
                  conversationId: message.conversationId,
                  deletedById: reviewerId,
                  deletedAt: new Date().toISOString(),
                },
              });
            } catch {
              logger.error('Moderated content realtime delivery failed.', {
                action: 'moderation.hide_delivery.failed',
                reportId,
              });
            }
          }
        }
      }
      logger.info('[Report Service] Review report success', {
        action: 'report.reviewed',
        reportId,
        reviewerId,
        status: input.status,
      });
      eventBus.publish('report.reviewed', {
        reportId,
        reporterId: reviewed.reporterId,
        reviewerId,
        status: reviewed.status,
      });
      return toReportResponse(reviewed);
    },
  };
}

const reportService = createReportService();

export const createReport = reportService.createReport;
export const listReports = reportService.listReports;
export const getReport = reportService.getReport;
export const reviewReport = reportService.reviewReport;

export const claimReport = reportService.claimReport;

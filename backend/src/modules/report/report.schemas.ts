import { ReportReasonCategory, ReportStatus } from '@prisma/client';
import { z } from 'zod';

const ContextId = z.string().uuid().transform(value => value.toLowerCase());
const ReportContextSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('PROFILE'), id: ContextId.optional() }),
  z.strictObject({ type: z.enum(['IMAGE', 'MESSAGE', 'CONVERSATION']), id: ContextId }),
]);

const HttpsUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => new URL(value).protocol === 'https:', {
    message: 'Evidence URLs must use HTTPS.',
  });

export const CreateReportSchema = z
  .object({
    reportedStudentId: z.string().uuid().transform(value => value.toLowerCase()),
    reasonCategory: z.enum([
      ReportReasonCategory.QUAY_ROI,
      ReportReasonCategory.NOI_DUNG_KHONG_PHU_HOP,
      ReportReasonCategory.LUA_DAO,
      ReportReasonCategory.GIA_MAO,
      ReportReasonCategory.SPAM,
      ReportReasonCategory.KHAC,
    ]),
    reasonNote: z.string().trim().min(1).max(2000).optional(),
    context: ReportContextSchema.optional(),
    evidenceUrls: z.array(HttpsUrlSchema).max(5).optional(),
  })
  .strict()
  .superRefine(({ context, reportedStudentId }, issues) => {
    if (context?.type === 'PROFILE' && context.id && context.id !== reportedStudentId) {
      issues.addIssue({
        code: 'custom',
        path: ['context', 'id'],
        message: 'A profile report must refer to the reported student.',
      });
    }
  });

export const ReportIdParamsSchema = z.object({
  reportId: z.string().uuid().transform(value => value.toLowerCase()),
});

export const ListReportsQuerySchema = z.object({
  status: z
    .enum([
      ReportStatus.CHO_DUYET,
      ReportStatus.DANG_XU_LY,
      ReportStatus.DA_XU_LY,
      ReportStatus.BAC_BO,
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().transform(value => value.toLowerCase()).optional(),
  scope: z.enum(['mine', 'unassigned']).default('mine'),
});

export const ReviewReportSchema = z
  .object({
    status: z.enum([
      ReportStatus.DANG_XU_LY,
      ReportStatus.DA_XU_LY,
      ReportStatus.BAC_BO,
    ]),
    decision: z.string().trim().min(1).max(2000).optional(),
    moderationAction: z.enum(['CLOSE', 'WARN', 'HIDE_CONTENT', 'SUSPEND', 'BAN']).optional(),
    version: z.iso.datetime(),
    endsAt: z.iso.datetime().optional(),
    note: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.moderationAction === 'SUSPEND' && (!value.endsAt || Date.parse(value.endsAt) <= Date.now())) {
      context.addIssue({ code: 'custom', path: ['endsAt'], message: 'Suspension requires a future expiration.' });
    }
    if (value.endsAt && value.moderationAction !== 'SUSPEND') {
      context.addIssue({ code: 'custom', path: ['endsAt'], message: 'Only suspensions may expire.' });
    }
    if (value.moderationAction && value.status !== ReportStatus.DA_XU_LY) {
      context.addIssue({
        code: 'custom',
        path: ['moderationAction'],
        message: 'Moderation actions require a resolved report.',
      });
    }
    if (value.status === ReportStatus.DA_XU_LY) {
      if (!value.decision) {
        context.addIssue({
          code: 'custom',
          path: ['decision'],
          message: 'A decision is required when resolving a report.',
        });
      }
      if (!value.moderationAction) {
        context.addIssue({
          code: 'custom',
          path: ['moderationAction'],
          message: 'An action is required when resolving a report.',
        });
      }
    }
  });

export type CreateReportBody = z.infer<typeof CreateReportSchema>;
export type ListReportsQuery = z.infer<typeof ListReportsQuerySchema>;
export type ReviewReportBody = z.infer<typeof ReviewReportSchema>;

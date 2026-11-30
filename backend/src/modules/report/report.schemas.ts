import { ReportReasonCategory, ReportStatus } from '@prisma/client';
import { z } from 'zod';
import { SanctionSchema } from '../account-policy/account-policy.schemas.js';

/** M6 / SEQ-25: PHOTO được thêm để báo cáo ảnh hồ sơ. */
export const REPORT_CONTEXT_TYPES = [
  'PROFILE',
  'PHOTO',
  'MESSAGE',
  'CONVERSATION',
  'INTERACTION',
  'MATCH',
  'OTHER',
] as const;

/** Các loại ngữ cảnh bắt buộc có id để xác minh và chụp lại nội dung (M6). */
export const CONTEXT_TYPES_REQUIRING_ID: readonly (typeof REPORT_CONTEXT_TYPES)[number][] = [
  'PHOTO',
  'MESSAGE',
  'CONVERSATION',
  'MATCH',
];

const ReportContextSchema = z
  .object({
    type: z.enum(REPORT_CONTEXT_TYPES),
    id: z.string().uuid().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (CONTEXT_TYPES_REQUIRING_ID.includes(value.type) && !value.id) {
      context.addIssue({
        code: 'custom',
        path: ['id'],
        message: `context.id is required for ${value.type}.`,
      });
    }
  });

/** M17: "<reporter_id>/bang-chung/<file>" trong bucket private-documents (kiểm chủ sở hữu ở service). */
const EvidencePathSchema = z.string().trim().min(1).max(512);

export const CreateReportSchema = z
  .object({
    reportedStudentId: z.string().uuid(),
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
    // m9: bằng chứng không bắt buộc khi đã có ngữ cảnh để kiểm duyệt viên xem nội dung.
    evidencePaths: z.array(EvidencePathSchema).max(5).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.context && value.evidencePaths.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['evidencePaths'],
        message: 'Provide the reported content (context) or at least one evidence file.',
      });
    }
  });

export const ReportIdParamsSchema = z.object({
  reportId: z.string().uuid(),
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
  // M7: me = báo cáo mình đang xử lý; unassigned = chưa ai nhận; all = tất cả.
  assigned: z.enum(['me', 'unassigned', 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});

/**
 * SEQ-26: DA_XU_LY bắt buộc decision + sanction (C3, M6); BAC_BO bắt buộc note (M8).
 */
export const ReviewReportSchema = z
  .object({
    status: z.enum([
      ReportStatus.DANG_XU_LY,
      ReportStatus.DA_XU_LY,
      ReportStatus.BAC_BO,
    ]),
    decision: z.string().trim().min(1).max(2000).optional(),
    sanction: SanctionSchema.optional(),
    note: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === ReportStatus.DA_XU_LY) {
      if (!value.decision) {
        context.addIssue({
          code: 'custom',
          path: ['decision'],
          message: 'A decision is required when resolving a report.',
        });
      }
      if (!value.sanction) {
        context.addIssue({
          code: 'custom',
          path: ['sanction'],
          message: 'A sanction is required when resolving a report.',
        });
      }
    } else if (value.sanction) {
      context.addIssue({
        code: 'custom',
        path: ['sanction'],
        message: 'A sanction can only be applied when resolving a report (DA_XU_LY).',
      });
    }
    if (value.status === ReportStatus.BAC_BO && !value.note) {
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'A reason (note) is required when dismissing a report.',
      });
    }
  });

export type CreateReportBody = z.infer<typeof CreateReportSchema>;
export type CreateReportInput = z.input<typeof CreateReportSchema>;
export type ListReportsQuery = z.infer<typeof ListReportsQuerySchema>;
export type ReviewReportBody = z.infer<typeof ReviewReportSchema>;

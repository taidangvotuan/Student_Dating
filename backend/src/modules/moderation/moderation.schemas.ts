import { TrangThaiDuyet } from '@prisma/client';
import { z } from 'zod';

export const MODERATION_DECISIONS = ['DUYET', 'TU_CHOI', 'AN'] as const;
export type ModerationDecision = (typeof MODERATION_DECISIONS)[number];

/** SEQ-27: Từ chối và Ẩn bắt buộc lý do (khớp CHECK *_ly_do_check trong SQL). */
export const ContentDecisionSchema = z
  .object({
    decision: z.enum(MODERATION_DECISIONS),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision !== 'DUYET' && !value.reason) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'A reason is required when rejecting or hiding content.',
      });
    }
  });

export const ContentQueueQuerySchema = z.object({
  status: z.enum(TrangThaiDuyet).default(TrangThaiDuyet.CHO_DUYET),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});

export const PhotoParamsSchema = z.object({ photoId: z.string().uuid() });
export const BioParamsSchema = z.object({ itemId: z.string().uuid() });

export type ContentDecisionBody = z.infer<typeof ContentDecisionSchema>;
export type ContentQueueQuery = z.infer<typeof ContentQueueQuerySchema>;

/** SEQ-27: chuyển trạng thái hợp lệ cho mỗi quyết định. */
export const DECISION_TRANSITIONS: Readonly<
  Record<ModerationDecision, { readonly from: readonly TrangThaiDuyet[]; readonly to: TrangThaiDuyet }>
> = {
  DUYET: { from: [TrangThaiDuyet.CHO_DUYET], to: TrangThaiDuyet.DA_DUYET },
  TU_CHOI: { from: [TrangThaiDuyet.CHO_DUYET], to: TrangThaiDuyet.TU_CHOI },
  AN: { from: [TrangThaiDuyet.CHO_DUYET, TrangThaiDuyet.DA_DUYET], to: TrangThaiDuyet.BI_AN },
};

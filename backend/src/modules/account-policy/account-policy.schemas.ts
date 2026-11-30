import { AccountStatus, BienPhapXuLy } from '@prisma/client';
import { z } from 'zod';

/** Tạm khóa tối đa 365 ngày; dài hơn thì dùng KHOA_VINH_VIEN. */
export const MAX_SUSPENSION_DAYS = 365;

export const LockUntilSchema = z.coerce
  .date()
  .refine((value) => value.getTime() > Date.now(), {
    message: 'khoaDen must be in the future.',
  })
  .refine((value) => value.getTime() <= Date.now() + MAX_SUSPENSION_DAYS * 86_400_000, {
    message: `khoaDen cannot be more than ${MAX_SUSPENSION_DAYS} days ahead.`,
  });

/** C3 / SEQ-26 bước 14: loại nội dung có thể bị ẩn bởi biện pháp AN_NOI_DUNG. */
export const HIDDEN_CONTENT_TYPES = ['PROFILE', 'PHOTO', 'MESSAGE', 'BIO'] as const;
export type HiddenContentType = (typeof HIDDEN_CONTENT_TYPES)[number];

export const HiddenContentSchema = z
  .object({
    type: z.enum(HIDDEN_CONTENT_TYPES),
    id: z.string().uuid(),
  })
  .strict();

export type HiddenContent = z.infer<typeof HiddenContentSchema>;

export const SanctionSchema = z
  .object({
    bienPhap: z.enum(BienPhapXuLy),
    khoaDen: LockUntilSchema.optional(),
    noiDungBiAn: HiddenContentSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.bienPhap === BienPhapXuLy.TAM_KHOA && !value.khoaDen) {
      context.addIssue({ code: 'custom', path: ['khoaDen'], message: 'TAM_KHOA requires khoaDen.' });
    }
    if (value.bienPhap !== BienPhapXuLy.TAM_KHOA && value.khoaDen) {
      context.addIssue({ code: 'custom', path: ['khoaDen'], message: 'khoaDen is only allowed with TAM_KHOA.' });
    }
    if (value.bienPhap === BienPhapXuLy.AN_NOI_DUNG && !value.noiDungBiAn) {
      context.addIssue({
        code: 'custom',
        path: ['noiDungBiAn'],
        message: 'AN_NOI_DUNG requires the content to hide.',
      });
    }
    if (value.bienPhap !== BienPhapXuLy.AN_NOI_DUNG && value.noiDungBiAn) {
      context.addIssue({
        code: 'custom',
        path: ['noiDungBiAn'],
        message: 'noiDungBiAn is only allowed with AN_NOI_DUNG.',
      });
    }
  });

export type SanctionBody = z.infer<typeof SanctionSchema>;

/** M10 / SEQ-28: Admin đổi trạng thái tài khoản (State-TaiKhoan). */
export const ADMIN_SETTABLE_STATUSES = [
  AccountStatus.HOAT_DONG,
  AccountStatus.TAM_KHOA,
  AccountStatus.KHOA_VINH_VIEN,
  AccountStatus.NGUNG_SU_DUNG,
] as const;

export const ChangeAccountStatusSchema = z
  .object({
    status: z.enum(ADMIN_SETTABLE_STATUSES),
    khoaDen: LockUntilSchema.optional(),
    reason: z.string().trim().min(1, 'A reason is required.').max(2000),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === AccountStatus.TAM_KHOA && !value.khoaDen) {
      context.addIssue({ code: 'custom', path: ['khoaDen'], message: 'TAM_KHOA requires khoaDen.' });
    }
    if (value.status !== AccountStatus.TAM_KHOA && value.khoaDen) {
      context.addIssue({ code: 'custom', path: ['khoaDen'], message: 'khoaDen is only allowed with TAM_KHOA.' });
    }
  });

export type ChangeAccountStatusBody = z.infer<typeof ChangeAccountStatusSchema>;

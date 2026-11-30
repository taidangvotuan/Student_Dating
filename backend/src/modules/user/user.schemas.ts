import { UserRole } from '@prisma/client';
import { z } from 'zod';

export const UserIdParamsSchema = z.object({
  userId: z.string().uuid(),
});

// C4 / SEQ-28: cho phép hạ về USER; bắt buộc lý do để ghi lich_su_xu_ly.
export const AssignRoleSchema = z
  .object({
    role: z.enum([UserRole.USER, UserRole.MODERATOR, UserRole.ADMIN]),
    reason: z.string().trim().min(1, 'A reason is required.').max(1000),
  })
  .strict();

export const RejectVerificationSchema = z.object({
  rejectionReason: z.string().trim().min(1),
});

// M17 / SEQ-13: đường dẫn "<student_id>/the-sinh-vien/<file>" trong bucket private-documents
// (tải lên bằng POST /api/media/upload-url với purpose THE_SINH_VIEN). Không nhận URL ngoài.
export const SubmitVerificationSchema = z
  .object({
    cardPath: z.string().trim().min(1).max(512),
  })
  .strict();

export type AssignRoleBody = z.infer<typeof AssignRoleSchema>;
export type RejectVerificationBody = z.infer<typeof RejectVerificationSchema>;
export type SubmitVerificationBody = z.infer<typeof SubmitVerificationSchema>;

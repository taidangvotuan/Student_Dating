import {
  AccountStatus,
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { z } from 'zod';

export { ChangeAccountStatusSchema } from '../account-policy/account-policy.schemas.js';

const OptionalText = z.string().trim().min(1).max(100).optional();

/** M10 / SEQ-28: bộ lọc danh sách người dùng cho Admin. */
export const ListUsersQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  accountStatus: z.enum(AccountStatus).optional(),
  role: z.enum(UserRole).optional(),
  verificationStatus: z.enum(VerificationStatus).optional(),
  faculty: OptionalText,
  cohort: OptionalText,
  lop: OptionalText,
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const UserIdParamsSchema = z.object({
  userId: z.string().uuid(),
});

/** Constraint-07: Admin tra cứu lich_su_xu_ly. */
export const ListAuditLogsQuerySchema = z
  .object({
    studentId: z.string().uuid().optional(),
    actorId: z.string().uuid().optional(),
    hanhDong: z.enum(HanhDongXuLy).optional(),
    loaiDoiTuong: z.enum(LoaiDoiTuongXuLy).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().uuid().optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: 'from must be before to.',
    path: ['from'],
  });

export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;
export type ListAuditLogsQuery = z.infer<typeof ListAuditLogsQuerySchema>;

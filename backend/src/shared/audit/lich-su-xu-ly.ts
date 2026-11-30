import {
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../errors/AppError.js';

/**
 * Constraint-07: ghi một dòng lich_su_xu_ly. Hàm chỉ nhận TransactionClient để bắt buộc
 * gọi bên trong cùng transaction với thay đổi chính (khóa tài khoản, xử lý báo cáo,
 * đổi quyền, kiểm duyệt nội dung).
 */
const JsonObjectSchema = z.record(z.string(), z.unknown());

export const LichSuXuLyEntrySchema = z
  .object({
    nguoiThucHienId: z.string().uuid().nullable(),
    loaiDoiTuong: z.enum(LoaiDoiTuongXuLy),
    doiTuongId: z.string().trim().min(1).max(200),
    sinhVienLienQuanId: z.string().uuid().nullable(),
    hanhDong: z.enum(HanhDongXuLy),
    giaTriCu: JsonObjectSchema.nullable(),
    giaTriMoi: JsonObjectSchema.nullable(),
    lyDo: z.string().trim().min(1).max(2000).nullable(),
  })
  .strict()
  .superRefine((entry, context) => {
    const reasonRequired: readonly HanhDongXuLy[] = [
      HanhDongXuLy.DOI_QUYEN,
      HanhDongXuLy.TU_CHOI_XAC_THUC,
      HanhDongXuLy.DOI_TRANG_THAI_TAI_KHOAN,
    ];
    if (reasonRequired.includes(entry.hanhDong) && entry.lyDo === null) {
      context.addIssue({
        code: 'custom',
        path: ['lyDo'],
        message: `A reason is required for ${entry.hanhDong}.`,
      });
    }
  });

export type LichSuXuLyEntry = z.input<typeof LichSuXuLyEntrySchema>;

function toJsonInput(
  value: Record<string, unknown> | null
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

export async function recordLichSuXuLy(
  transaction: Prisma.TransactionClient,
  entry: LichSuXuLyEntry
): Promise<string> {
  const parsed = LichSuXuLyEntrySchema.safeParse(entry);
  if (!parsed.success) {
    throw new AppError(500, 'Invalid audit log entry.', 'AUDIT_ENTRY_INVALID');
  }

  const created = await transaction.lichSuXuLy.create({
    data: {
      nguoiThucHienId: parsed.data.nguoiThucHienId,
      loaiDoiTuong: parsed.data.loaiDoiTuong,
      doiTuongId: parsed.data.doiTuongId,
      sinhVienLienQuanId: parsed.data.sinhVienLienQuanId,
      hanhDong: parsed.data.hanhDong,
      giaTriCu: toJsonInput(parsed.data.giaTriCu),
      giaTriMoi: toJsonInput(parsed.data.giaTriMoi),
      lyDo: parsed.data.lyDo,
    },
    select: { id: true },
  });
  return created.id;
}

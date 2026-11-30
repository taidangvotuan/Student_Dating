import {
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';
import type { SystemConfigKey } from './system-config.schemas.js';

export interface SystemConfigRow {
  readonly khoa: string;
  readonly giaTri: unknown;
  readonly moTa: string | null;
  readonly nguoiCapNhatId: string | null;
  readonly updatedAt: Date;
}

export interface SystemConfigRepository {
  /** Trả về giá trị JSON thô; undefined nếu khóa chưa được nạp. */
  findValue(key: SystemConfigKey): Promise<unknown>;
  listAll(): Promise<readonly SystemConfigRow[]>;
  /**
   * M11 / SEQ-29 / Constraint-07: cập nhật giá trị và ghi lich_su_xu_ly cùng transaction.
   * Trả về undefined nếu khóa không tồn tại.
   */
  updateValue(
    key: SystemConfigKey,
    value: Prisma.InputJsonValue,
    actorId: string,
    reason: string | null
  ): Promise<SystemConfigRow | undefined>;
}

const rowSelect = {
  khoa: true,
  giaTri: true,
  moTa: true,
  nguoiCapNhatId: true,
  updatedAt: true,
} satisfies Prisma.CauHinhHeThongSelect;

export function createSystemConfigRepository(
  client: PrismaClient = prisma
): SystemConfigRepository {
  return {
    async findValue(key) {
      const row = await client.cauHinhHeThong.findUnique({
        where: { khoa: key },
        select: { giaTri: true },
      });
      return row?.giaTri ?? undefined;
    },

    listAll() {
      return client.cauHinhHeThong.findMany({ orderBy: { khoa: 'asc' }, select: rowSelect });
    },

    async updateValue(key, value, actorId, reason) {
      return client.$transaction(async (transaction) => {
        const current = await transaction.cauHinhHeThong.findUnique({
          where: { khoa: key },
          select: { giaTri: true },
        });
        if (!current) return undefined;

        const updated = await transaction.cauHinhHeThong.update({
          where: { khoa: key },
          data: { giaTri: value, nguoiCapNhatId: actorId },
          select: rowSelect,
        });

        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: actorId,
          loaiDoiTuong: LoaiDoiTuongXuLy.CAU_HINH,
          doiTuongId: key,
          sinhVienLienQuanId: null,
          hanhDong: HanhDongXuLy.CAP_NHAT_CAU_HINH,
          giaTriCu: { value: current.giaTri },
          giaTriMoi: { value },
          lyDo: reason,
        });
        return updated;
      });
    },
  };
}

export const systemConfigRepository = createSystemConfigRepository();

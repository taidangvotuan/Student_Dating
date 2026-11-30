import {
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  TrangThaiDuyet,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';
import {
  DECISION_TRANSITIONS,
  type ModerationDecision,
} from './moderation.schemas.js';

const photoQueueSelect = {
  id: true,
  studentId: true,
  duongDan: true,
  thuTu: true,
  laAnhDaiDien: true,
  trangThaiDuyet: true,
  nguoiDuyetId: true,
  lyDoDuyet: true,
  thoiDiemDuyet: true,
  createdAt: true,
  profile: { select: { fullName: true } },
} satisfies Prisma.AnhHoSoSelect;

const bioQueueSelect = {
  id: true,
  studentId: true,
  noiDung: true,
  trangThai: true,
  nguoiDuyetId: true,
  lyDoDuyet: true,
  thoiDiemDuyet: true,
  createdAt: true,
  profile: { select: { fullName: true } },
} satisfies Prisma.KiemDuyetGioiThieuSelect;

export type PhotoQueueItem = Prisma.AnhHoSoGetPayload<{ select: typeof photoQueueSelect }>;
export type BioQueueItem = Prisma.KiemDuyetGioiThieuGetPayload<{ select: typeof bioQueueSelect }>;

export type DecisionResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-transition'; readonly from: TrangThaiDuyet }
  | {
      readonly kind: 'decided';
      readonly studentId: string;
      readonly from: TrangThaiDuyet;
      readonly to: TrangThaiDuyet;
    };

export interface ModerationRepository {
  listPhotos(status: TrangThaiDuyet, limit: number, cursor?: string): Promise<{
    items: readonly PhotoQueueItem[];
    nextCursor: string | null;
  }>;
  listBios(status: TrangThaiDuyet, limit: number, cursor?: string): Promise<{
    items: readonly BioQueueItem[];
    nextCursor: string | null;
  }>;
  /** SEQ-27 / Constraint-07: quyết định và lich_su_xu_ly trong cùng transaction. */
  decidePhoto(
    moderatorId: string,
    photoId: string,
    decision: ModerationDecision,
    reason: string | null
  ): Promise<DecisionResult>;
  decideBio(
    moderatorId: string,
    itemId: string,
    decision: ModerationDecision,
    reason: string | null
  ): Promise<DecisionResult>;
}

function page<T extends { id: string }>(records: readonly T[], limit: number) {
  const hasMore = records.length > limit;
  const items = hasMore ? records.slice(0, limit) : records;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export function createModerationRepository(client: PrismaClient = prisma): ModerationRepository {
  return {
    async listPhotos(status, limit, cursor) {
      const records = await client.anhHoSo.findMany({
        where: { trangThaiDuyet: status },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: photoQueueSelect,
      });
      return page(records, limit);
    },

    async listBios(status, limit, cursor) {
      const records = await client.kiemDuyetGioiThieu.findMany({
        where: { trangThai: status },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: bioQueueSelect,
      });
      return page(records, limit);
    },

    async decidePhoto(moderatorId, photoId, decision, reason) {
      const transition = DECISION_TRANSITIONS[decision];
      return client.$transaction(async (transaction) => {
        const photo = await transaction.anhHoSo.findUnique({
          where: { id: photoId },
          select: { studentId: true, trangThaiDuyet: true },
        });
        if (!photo) return { kind: 'not-found' } as const;
        if (!transition.from.includes(photo.trangThaiDuyet)) {
          return { kind: 'invalid-transition', from: photo.trangThaiDuyet } as const;
        }

        // Cập nhật có điều kiện trạng thái cũ: hai kiểm duyệt viên không ghi đè nhau.
        const updated = await transaction.anhHoSo.updateMany({
          where: { id: photoId, trangThaiDuyet: photo.trangThaiDuyet },
          data: {
            trangThaiDuyet: transition.to,
            nguoiDuyetId: moderatorId,
            lyDoDuyet: reason,
            thoiDiemDuyet: new Date(),
            ...(transition.to !== TrangThaiDuyet.DA_DUYET && { laAnhDaiDien: false }),
          },
        });
        if (updated.count === 0) {
          return { kind: 'invalid-transition', from: photo.trangThaiDuyet } as const;
        }

        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: moderatorId,
          loaiDoiTuong: LoaiDoiTuongXuLy.ANH_HO_SO,
          doiTuongId: photoId,
          sinhVienLienQuanId: photo.studentId,
          hanhDong: HanhDongXuLy.KIEM_DUYET_NOI_DUNG,
          giaTriCu: { trangThai: photo.trangThaiDuyet },
          giaTriMoi: { trangThai: transition.to, decision },
          lyDo: reason,
        });
        return {
          kind: 'decided',
          studentId: photo.studentId,
          from: photo.trangThaiDuyet,
          to: transition.to,
        } as const;
      });
    },

    async decideBio(moderatorId, itemId, decision, reason) {
      const transition = DECISION_TRANSITIONS[decision];
      return client.$transaction(async (transaction) => {
        const item = await transaction.kiemDuyetGioiThieu.findUnique({
          where: { id: itemId },
          select: { studentId: true, trangThai: true, noiDung: true },
        });
        if (!item) return { kind: 'not-found' } as const;
        if (!transition.from.includes(item.trangThai)) {
          return { kind: 'invalid-transition', from: item.trangThai } as const;
        }

        const updated = await transaction.kiemDuyetGioiThieu.updateMany({
          where: { id: itemId, trangThai: item.trangThai },
          data: {
            trangThai: transition.to,
            nguoiDuyetId: moderatorId,
            lyDoDuyet: reason,
            thoiDiemDuyet: new Date(),
          },
        });
        if (updated.count === 0) {
          return { kind: 'invalid-transition', from: item.trangThai } as const;
        }

        // M5: profiles.bio chỉ chứa nội dung đã duyệt.
        if (transition.to === TrangThaiDuyet.DA_DUYET) {
          await transaction.profile.update({
            where: { studentId: item.studentId },
            data: { bio: item.noiDung },
          });
        } else if (item.trangThai === TrangThaiDuyet.DA_DUYET) {
          await transaction.profile.updateMany({
            where: { studentId: item.studentId, bio: item.noiDung },
            data: { bio: null },
          });
        }

        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: moderatorId,
          loaiDoiTuong: LoaiDoiTuongXuLy.NOI_DUNG,
          doiTuongId: itemId,
          sinhVienLienQuanId: item.studentId,
          hanhDong: HanhDongXuLy.KIEM_DUYET_NOI_DUNG,
          giaTriCu: { trangThai: item.trangThai },
          giaTriMoi: { trangThai: transition.to, decision },
          lyDo: reason,
        });
        return {
          kind: 'decided',
          studentId: item.studentId,
          from: item.trangThai,
          to: transition.to,
        } as const;
      });
    },
  };
}

export const moderationRepository = createModerationRepository();

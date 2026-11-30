import {
  Prisma,
  TrangThaiDuyet,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { MAX_PROFILE_PHOTOS } from './photo.schemas.js';

const photoSelect = {
  id: true,
  duongDan: true,
  thuTu: true,
  laAnhDaiDien: true,
  trangThaiDuyet: true,
  lyDoDuyet: true,
  createdAt: true,
} satisfies Prisma.AnhHoSoSelect;

export type PhotoRecord = Prisma.AnhHoSoGetPayload<{ select: typeof photoSelect }>;

export type AddPhotoResult =
  | { readonly kind: 'created'; readonly photo: PhotoRecord }
  | { readonly kind: 'limit-reached' }
  | { readonly kind: 'duplicate' };

export type SetAvatarResult =
  | { readonly kind: 'updated'; readonly photo: PhotoRecord }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'not-allowed' };

export interface PhotoRepository {
  listOwn(studentId: string): Promise<readonly PhotoRecord[]>;
  /** M5: ảnh mới luôn ở CHO_DUYET; chọn vị trí trống đầu tiên trong 0..5. */
  addPhoto(studentId: string, path: string, makeAvatar: boolean): Promise<AddPhotoResult>;
  /** Trả về đường dẫn đã xóa để service dọn file trong kho; null nếu không thuộc người gọi. */
  deletePhoto(studentId: string, photoId: string): Promise<string | null>;
  setAvatar(studentId: string, photoId: string): Promise<SetAvatarResult>;
}

/** Ảnh bị từ chối hoặc bị ẩn không được dùng làm ảnh đại diện. */
const AVATAR_ELIGIBLE: readonly TrangThaiDuyet[] = [TrangThaiDuyet.CHO_DUYET, TrangThaiDuyet.DA_DUYET];

export function createPhotoRepository(client: PrismaClient = prisma): PhotoRepository {
  return {
    listOwn(studentId) {
      return client.anhHoSo.findMany({
        where: { studentId },
        orderBy: { thuTu: 'asc' },
        select: photoSelect,
      });
    },

    async addPhoto(studentId, path, makeAvatar) {
      try {
        return await client.$transaction(async (transaction) => {
          // Khóa dòng hồ sơ để hai lần thêm ảnh đồng thời không lấy trùng vị trí.
          await transaction.$queryRaw`
            SELECT student_id FROM public.profiles WHERE student_id = ${studentId}::uuid FOR UPDATE
          `;
          const existing = await transaction.anhHoSo.findMany({
            where: { studentId },
            select: { thuTu: true },
          });
          if (existing.length >= MAX_PROFILE_PHOTOS) return { kind: 'limit-reached' } as const;

          const used = new Set(existing.map((photo) => photo.thuTu));
          const thuTu = [...Array(MAX_PROFILE_PHOTOS).keys()].find((slot) => !used.has(slot)) ?? 0;

          if (makeAvatar) {
            await transaction.anhHoSo.updateMany({
              where: { studentId, laAnhDaiDien: true },
              data: { laAnhDaiDien: false },
            });
          }
          const photo = await transaction.anhHoSo.create({
            data: { studentId, duongDan: path, thuTu, laAnhDaiDien: makeAvatar },
            select: photoSelect,
          });
          return { kind: 'created', photo } as const;
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return { kind: 'duplicate' };
        }
        throw error;
      }
    },

    async deletePhoto(studentId, photoId) {
      return client.$transaction(async (transaction) => {
        const photo = await transaction.anhHoSo.findFirst({
          where: { id: photoId, studentId },
          select: { id: true, duongDan: true },
        });
        if (!photo) return null;
        await transaction.anhHoSo.delete({ where: { id: photo.id } });
        return photo.duongDan;
      });
    },

    async setAvatar(studentId, photoId) {
      return client.$transaction(async (transaction) => {
        const photo = await transaction.anhHoSo.findFirst({
          where: { id: photoId, studentId },
          select: { id: true, trangThaiDuyet: true },
        });
        if (!photo) return { kind: 'not-found' } as const;
        if (!AVATAR_ELIGIBLE.includes(photo.trangThaiDuyet)) return { kind: 'not-allowed' } as const;

        await transaction.anhHoSo.updateMany({
          where: { studentId, laAnhDaiDien: true, NOT: { id: photoId } },
          data: { laAnhDaiDien: false },
        });
        const updated = await transaction.anhHoSo.update({
          where: { id: photoId },
          data: { laAnhDaiDien: true },
          select: photoSelect,
        });
        return { kind: 'updated', photo: updated } as const;
      });
    },
  };
}

export const photoRepository = createPhotoRepository();

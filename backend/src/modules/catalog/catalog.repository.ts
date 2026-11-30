import {
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';
import type {
  CreateInterestBody,
  CreateInterestGroupBody,
  UpdateInterestBody,
  UpdateInterestGroupBody,
} from './catalog.schemas.js';

const groupSelect = {
  id: true,
  ten: true,
  moTa: true,
  dangHoatDong: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { interests: true } },
} satisfies Prisma.NhomSoThichSelect;

const interestSelect = {
  id: true,
  name: true,
  isActive: true,
  nhomSoThichId: true,
  createdAt: true,
  updatedAt: true,
  nhomSoThich: { select: { id: true, ten: true } },
  _count: { select: { profileInterests: true, tieuChiSoThich: true } },
} satisfies Prisma.InterestSelect;

export type GroupRecord = Prisma.NhomSoThichGetPayload<{ select: typeof groupSelect }>;
export type InterestRecord = Prisma.InterestGetPayload<{ select: typeof interestSelect }>;

export type CatalogWriteResult<T> =
  | { readonly kind: 'ok'; readonly record: T }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'duplicate-name' }
  | { readonly kind: 'group-not-found' };

/** M11: mục đang được dùng chỉ bị tắt; mục chưa dùng bị xóa hẳn. */
export type CatalogDeleteResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'deactivated' }
  | { readonly kind: 'deleted' };

export interface CatalogRepository {
  listGroups(): Promise<readonly GroupRecord[]>;
  createGroup(actorId: string, body: CreateInterestGroupBody): Promise<CatalogWriteResult<GroupRecord>>;
  updateGroup(
    actorId: string,
    id: string,
    body: UpdateInterestGroupBody,
    reason: string | null
  ): Promise<CatalogWriteResult<GroupRecord>>;
  deleteGroup(actorId: string, id: string, reason: string | null): Promise<CatalogDeleteResult>;
  listInterests(): Promise<readonly InterestRecord[]>;
  createInterest(actorId: string, body: CreateInterestBody): Promise<CatalogWriteResult<InterestRecord>>;
  updateInterest(
    actorId: string,
    id: string,
    body: UpdateInterestBody,
    reason: string | null
  ): Promise<CatalogWriteResult<InterestRecord>>;
  deleteInterest(actorId: string, id: string, reason: string | null): Promise<CatalogDeleteResult>;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

type AuditInput = {
  readonly actorId: string;
  readonly loai: typeof LoaiDoiTuongXuLy.SO_THICH | typeof LoaiDoiTuongXuLy.NHOM_SO_THICH;
  readonly id: string;
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown> | null;
  readonly reason: string | null;
};

async function audit(transaction: Prisma.TransactionClient, input: AuditInput) {
  await recordLichSuXuLy(transaction, {
    nguoiThucHienId: input.actorId,
    loaiDoiTuong: input.loai,
    doiTuongId: input.id,
    sinhVienLienQuanId: null,
    hanhDong: HanhDongXuLy.CAP_NHAT_DANH_MUC,
    giaTriCu: input.before,
    giaTriMoi: input.after,
    lyDo: input.reason,
  });
}

/** Tên trùng không phân biệt hoa thường (index *_ci_uq trong SQL). */
async function nameTaken(
  transaction: Prisma.TransactionClient,
  table: 'interest' | 'group',
  name: string,
  excludeId?: string
): Promise<boolean> {
  const exclude = excludeId ? Prisma.sql`AND id <> ${excludeId}::uuid` : Prisma.empty;
  const rows = table === 'interest'
    ? await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id FROM public.interests
        WHERE lower(btrim(name)) = lower(btrim(${name})) ${exclude} LIMIT 1`
    : await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id FROM public.nhom_so_thich
        WHERE lower(btrim(ten)) = lower(btrim(${name})) ${exclude} LIMIT 1`;
  return rows.length > 0;
}

export function createCatalogRepository(client: PrismaClient = prisma): CatalogRepository {
  async function guarded<T>(work: () => Promise<CatalogWriteResult<T>>): Promise<CatalogWriteResult<T>> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error)) return { kind: 'duplicate-name' };
      if (isForeignKeyViolation(error)) return { kind: 'group-not-found' };
      throw error;
    }
  }

  return {
    listGroups() {
      return client.nhomSoThich.findMany({ orderBy: { ten: 'asc' }, select: groupSelect });
    },

    createGroup(actorId, body) {
      return guarded<GroupRecord>(() => client.$transaction(async (transaction): Promise<CatalogWriteResult<GroupRecord>> => {
        if (await nameTaken(transaction, 'group', body.ten)) return { kind: 'duplicate-name' } as const;
        const record = await transaction.nhomSoThich.create({
          data: { ten: body.ten, moTa: body.moTa ?? null },
          select: groupSelect,
        });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.NHOM_SO_THICH, id: record.id,
          before: null, after: { ten: record.ten, moTa: record.moTa }, reason: null,
        });
        return { kind: 'ok', record } as const;
      }));
    },

    updateGroup(actorId, id, body, reason) {
      return guarded<GroupRecord>(() => client.$transaction(async (transaction): Promise<CatalogWriteResult<GroupRecord>> => {
        const current = await transaction.nhomSoThich.findUnique({ where: { id }, select: groupSelect });
        if (!current) return { kind: 'not-found' } as const;
        if (body.ten && (await nameTaken(transaction, 'group', body.ten, id))) {
          return { kind: 'duplicate-name' } as const;
        }
        const record = await transaction.nhomSoThich.update({ where: { id }, data: body, select: groupSelect });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.NHOM_SO_THICH, id,
          before: { ten: current.ten, moTa: current.moTa, dangHoatDong: current.dangHoatDong },
          after: { ten: record.ten, moTa: record.moTa, dangHoatDong: record.dangHoatDong },
          reason,
        });
        return { kind: 'ok', record } as const;
      }));
    },

    async deleteGroup(actorId, id, reason) {
      return client.$transaction(async (transaction) => {
        const current = await transaction.nhomSoThich.findUnique({ where: { id }, select: groupSelect });
        if (!current) return { kind: 'not-found' } as const;

        if (current._count.interests > 0) {
          await transaction.nhomSoThich.update({ where: { id }, data: { dangHoatDong: false } });
          await audit(transaction, {
            actorId, loai: LoaiDoiTuongXuLy.NHOM_SO_THICH, id,
            before: { dangHoatDong: current.dangHoatDong }, after: { dangHoatDong: false }, reason,
          });
          return { kind: 'deactivated' } as const;
        }

        await transaction.nhomSoThich.delete({ where: { id } });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.NHOM_SO_THICH, id,
          before: { ten: current.ten, moTa: current.moTa }, after: null, reason,
        });
        return { kind: 'deleted' } as const;
      });
    },

    listInterests() {
      return client.interest.findMany({ orderBy: { name: 'asc' }, select: interestSelect });
    },

    createInterest(actorId, body) {
      return guarded<InterestRecord>(() => client.$transaction(async (transaction): Promise<CatalogWriteResult<InterestRecord>> => {
        if (await nameTaken(transaction, 'interest', body.name)) return { kind: 'duplicate-name' } as const;
        const record = await transaction.interest.create({
          data: { name: body.name, nhomSoThichId: body.nhomSoThichId ?? null },
          select: interestSelect,
        });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.SO_THICH, id: record.id,
          before: null, after: { name: record.name, nhomSoThichId: record.nhomSoThichId }, reason: null,
        });
        return { kind: 'ok', record } as const;
      }));
    },

    updateInterest(actorId, id, body, reason) {
      return guarded<InterestRecord>(() => client.$transaction(async (transaction): Promise<CatalogWriteResult<InterestRecord>> => {
        const current = await transaction.interest.findUnique({ where: { id }, select: interestSelect });
        if (!current) return { kind: 'not-found' } as const;
        if (body.name && (await nameTaken(transaction, 'interest', body.name, id))) {
          return { kind: 'duplicate-name' } as const;
        }
        const record = await transaction.interest.update({ where: { id }, data: body, select: interestSelect });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.SO_THICH, id,
          before: { name: current.name, nhomSoThichId: current.nhomSoThichId, isActive: current.isActive },
          after: { name: record.name, nhomSoThichId: record.nhomSoThichId, isActive: record.isActive },
          reason,
        });
        return { kind: 'ok', record } as const;
      }));
    },

    async deleteInterest(actorId, id, reason) {
      return client.$transaction(async (transaction) => {
        const current = await transaction.interest.findUnique({ where: { id }, select: interestSelect });
        if (!current) return { kind: 'not-found' } as const;

        // M11: sở thích đang có sinh viên chọn hoặc nằm trong tiêu chí chỉ bị tắt.
        if (current._count.profileInterests > 0 || current._count.tieuChiSoThich > 0) {
          await transaction.interest.update({ where: { id }, data: { isActive: false } });
          await audit(transaction, {
            actorId, loai: LoaiDoiTuongXuLy.SO_THICH, id,
            before: { isActive: current.isActive }, after: { isActive: false }, reason,
          });
          return { kind: 'deactivated' } as const;
        }

        await transaction.interest.delete({ where: { id } });
        await audit(transaction, {
          actorId, loai: LoaiDoiTuongXuLy.SO_THICH, id,
          before: { name: current.name, nhomSoThichId: current.nhomSoThichId }, after: null, reason,
        });
        return { kind: 'deleted' } as const;
      });
    },
  };
}

export const catalogRepository = createCatalogRepository();

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { recordLichSuXuLy } from '../src/shared/audit/lich-su-xu-ly.js';
import { AppError } from '../src/shared/errors/AppError.js';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const studentId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

function createTransaction() {
  const created: unknown[] = [];
  const transaction = {
    lichSuXuLy: {
      create: async (args: unknown) => {
        created.push(args);
        return { id: 'audit-id' };
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { transaction, created };
}

describe('recordLichSuXuLy (Constraint-07)', () => {
  it('writes a validated entry and stores null JSON values as SQL NULL', async () => {
    const { transaction, created } = createTransaction();

    assert.equal(
      await recordLichSuXuLy(transaction, {
        nguoiThucHienId: null,
        loaiDoiTuong: 'BAO_CAO',
        doiTuongId: 'report-id',
        sinhVienLienQuanId: studentId,
        hanhDong: 'XU_LY_BAO_CAO',
        giaTriCu: null,
        giaTriMoi: { status: 'DA_XU_LY' },
        lyDo: null,
      }),
      'audit-id'
    );
    assert.deepEqual(created, [{
      data: {
        nguoiThucHienId: null,
        loaiDoiTuong: 'BAO_CAO',
        doiTuongId: 'report-id',
        sinhVienLienQuanId: studentId,
        hanhDong: 'XU_LY_BAO_CAO',
        giaTriCu: Prisma.DbNull,
        giaTriMoi: { status: 'DA_XU_LY' },
        lyDo: null,
      },
      select: { id: true },
    }]);
  });

  for (const hanhDong of ['DOI_QUYEN', 'TU_CHOI_XAC_THUC', 'DOI_TRANG_THAI_TAI_KHOAN'] as const) {
    it(`requires a reason for ${hanhDong} and writes nothing otherwise`, async () => {
      const { transaction, created } = createTransaction();

      await assert.rejects(
        () => recordLichSuXuLy(transaction, {
          nguoiThucHienId: actorId,
          loaiDoiTuong: 'TAI_KHOAN',
          doiTuongId: studentId,
          sinhVienLienQuanId: studentId,
          hanhDong,
          giaTriCu: null,
          giaTriMoi: null,
          lyDo: null,
        }),
        (error: unknown) => error instanceof AppError && error.code === 'AUDIT_ENTRY_INVALID'
      );
      assert.deepEqual(created, []);
    });
  }

  it('rejects malformed actor IDs', async () => {
    const { transaction } = createTransaction();

    await assert.rejects(
      () => recordLichSuXuLy(transaction, {
        nguoiThucHienId: 'not-a-uuid',
        loaiDoiTuong: 'PHAN_QUYEN',
        doiTuongId: studentId,
        sinhVienLienQuanId: studentId,
        hanhDong: 'DOI_QUYEN',
        giaTriCu: null,
        giaTriMoi: null,
        lyDo: 'Lý do',
      }),
      (error: unknown) => error instanceof AppError && error.statusCode === 500
    );
  });
});

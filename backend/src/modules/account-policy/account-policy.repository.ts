import {
  AccountStatus,
  BienPhapXuLy,
  ConversationStatus,
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  MatchStatus,
  MessageStatus,
  ProfileVisibility,
  TrangThaiDuyet,
  UserRole,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { HiddenContent } from './account-policy.schemas.js';

export interface CancelledMatch {
  readonly matchId: string;
  readonly otherStudentId: string;
}

/** Hệ quả cần xử lý sau khi commit: xóa cache, ngắt socket, thông báo, realtime. */
export interface AccountRestrictionEffects {
  readonly studentId: string;
  readonly accountStatus: AccountStatus;
  readonly khoaDen: Date | null;
  readonly sessionRevoked: boolean;
  readonly cancelledMatches: readonly CancelledMatch[];
}

export interface SanctionInput {
  readonly actorId: string;
  readonly studentId: string;
  readonly bienPhap: BienPhapXuLy;
  readonly lyDo: string;
  readonly khoaDen?: Date;
  readonly noiDungBiAn?: HiddenContent;
  readonly reportId?: string;
}

export interface SanctionResult extends AccountRestrictionEffects {
  readonly sanctionId: string;
  readonly bienPhap: BienPhapXuLy;
}

export interface StatusChangeInput {
  readonly actorId: string;
  readonly studentId: string;
  readonly status: AccountStatus;
  readonly khoaDen?: Date;
  readonly lyDo: string;
}

const LOCKED_STATUSES: readonly AccountStatus[] = [
  AccountStatus.TAM_KHOA,
  AccountStatus.KHOA_VINH_VIEN,
  AccountStatus.NGUNG_SU_DUNG,
];

/**
 * Constraint-05: tài khoản bị khóa hoặc ngừng sử dụng không còn kết nối nào hoạt động.
 * Hủy mọi match chưa hủy và đóng hội thoại tương ứng (cùng transaction với thao tác chính).
 */
export async function cancelActiveMatchesOf(
  transaction: Prisma.TransactionClient,
  studentId: string
): Promise<CancelledMatch[]> {
  const matches = await transaction.match.updateManyAndReturn({
    where: {
      status: { not: MatchStatus.DA_HUY },
      OR: [{ studentAId: studentId }, { studentBId: studentId }],
    },
    data: { status: MatchStatus.DA_HUY },
    select: { id: true, studentAId: true, studentBId: true },
  });
  if (matches.length > 0) {
    await transaction.conversation.updateMany({
      where: { matchId: { in: matches.map((match) => match.id) } },
      data: { status: ConversationStatus.KHONG_HOAT_DONG },
    });
  }
  return matches.map((match) => ({
    matchId: match.id,
    otherStudentId: match.studentAId === studentId ? match.studentBId : match.studentAId,
  }));
}

async function loadTarget(transaction: Prisma.TransactionClient, studentId: string) {
  // Khóa dòng sinh viên để hai thao tác xử lý đồng thời không ghi đè trạng thái của nhau.
  const locked = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT id::text AS id FROM public.students WHERE id = ${studentId}::uuid FOR UPDATE
  `;
  if (locked.length === 0) {
    throw new AppError(404, 'Student not found.', 'USER_NOT_FOUND');
  }
  return transaction.student.findUniqueOrThrow({
    where: { id: studentId },
    select: {
      accountStatus: true,
      khoaDen: true,
      userRole: { select: { role: true } },
    },
  });
}

/** C3 / SEQ-26 bước 14: ẩn đúng nội dung thuộc về người bị xử lý. */
async function hideContent(
  transaction: Prisma.TransactionClient,
  input: SanctionInput,
  content: HiddenContent
): Promise<void> {
  const now = new Date();
  switch (content.type) {
    case 'PROFILE': {
      if (content.id !== input.studentId) {
        throw new AppError(422, 'The profile does not belong to this student.', 'CONTENT_NOT_OWNED');
      }
      // State-HoSoHenHo: * → BI_KHOA do kiểm duyệt viên.
      await transaction.profile.update({
        where: { studentId: input.studentId },
        data: { visibility: ProfileVisibility.BI_KHOA },
      });
      return;
    }
    case 'PHOTO': {
      const result = await transaction.anhHoSo.updateMany({
        where: { id: content.id, studentId: input.studentId },
        data: {
          trangThaiDuyet: TrangThaiDuyet.BI_AN,
          nguoiDuyetId: input.actorId,
          lyDoDuyet: input.lyDo,
          thoiDiemDuyet: now,
          laAnhDaiDien: false,
        },
      });
      if (result.count === 0) {
        throw new AppError(404, 'Photo not found for this student.', 'CONTENT_NOT_FOUND');
      }
      return;
    }
    case 'MESSAGE': {
      // Nội dung gốc đã được chụp lại trong reports.noi_dung_chup (M6).
      const result = await transaction.message.updateMany({
        where: { id: content.id, senderId: input.studentId, status: MessageStatus.DA_GUI },
        data: { status: MessageStatus.DA_XOA, body: null, deletedAt: now },
      });
      if (result.count === 0) {
        throw new AppError(404, 'Message not found for this student.', 'CONTENT_NOT_FOUND');
      }
      return;
    }
    case 'BIO': {
      const result = await transaction.kiemDuyetGioiThieu.updateMany({
        where: { id: content.id, studentId: input.studentId, trangThai: TrangThaiDuyet.DA_DUYET },
        data: {
          trangThai: TrangThaiDuyet.BI_AN,
          nguoiDuyetId: input.actorId,
          lyDoDuyet: input.lyDo,
          thoiDiemDuyet: now,
        },
      });
      if (result.count === 0) {
        throw new AppError(404, 'Approved bio not found for this student.', 'CONTENT_NOT_FOUND');
      }
      await transaction.profile.update({
        where: { studentId: input.studentId },
        data: { bio: null },
      });
      return;
    }
  }
}

/**
 * C3, M6 / SEQ-26 / Constraint-07: áp dụng biện pháp bên trong transaction do người gọi mở
 * (cùng transaction với cập nhật báo cáo). Ghi bien_phap_xu_ly và lich_su_xu_ly.
 */
export async function applySanctionInTransaction(
  transaction: Prisma.TransactionClient,
  input: SanctionInput
): Promise<SanctionResult> {
  const target = await loadTarget(transaction, input.studentId);
  if ((target.userRole?.role ?? UserRole.USER) !== UserRole.USER) {
    throw new AppError(
      409,
      'Moderators and admins must be demoted before they can be sanctioned.',
      'TARGET_IS_STAFF'
    );
  }
  if (target.accountStatus === AccountStatus.KHOA_VINH_VIEN) {
    throw new AppError(409, 'The account is already permanently locked.', 'ACCOUNT_ALREADY_BANNED');
  }

  let accountStatus: AccountStatus = target.accountStatus;
  let khoaDen: Date | null = target.khoaDen;
  let cancelledMatches: CancelledMatch[] = [];

  switch (input.bienPhap) {
    case BienPhapXuLy.CANH_CAO:
      break;
    case BienPhapXuLy.AN_NOI_DUNG:
      if (!input.noiDungBiAn) {
        throw new AppError(422, 'AN_NOI_DUNG requires the content to hide.', 'SANCTION_INVALID');
      }
      await hideContent(transaction, input, input.noiDungBiAn);
      break;
    case BienPhapXuLy.TAM_KHOA:
      if (!input.khoaDen) {
        throw new AppError(422, 'TAM_KHOA requires khoaDen.', 'SANCTION_INVALID');
      }
      accountStatus = AccountStatus.TAM_KHOA;
      khoaDen = input.khoaDen;
      break;
    case BienPhapXuLy.KHOA_VINH_VIEN:
      accountStatus = AccountStatus.KHOA_VINH_VIEN;
      khoaDen = null;
      break;
  }

  const statusChanged =
    accountStatus !== target.accountStatus ||
    (khoaDen?.getTime() ?? null) !== (target.khoaDen?.getTime() ?? null);
  if (statusChanged) {
    await transaction.student.update({
      where: { id: input.studentId },
      data: { accountStatus, khoaDen },
    });
  }
  if (LOCKED_STATUSES.includes(accountStatus) && accountStatus !== target.accountStatus) {
    cancelledMatches = await cancelActiveMatchesOf(transaction, input.studentId);
  }

  const sanction = await transaction.bienPhapApDung.create({
    data: {
      studentId: input.studentId,
      reportId: input.reportId ?? null,
      bienPhap: input.bienPhap,
      khoaDen: input.bienPhap === BienPhapXuLy.TAM_KHOA ? khoaDen : null,
      ...(input.noiDungBiAn && { noiDungBiAn: { ...input.noiDungBiAn } }),
      lyDo: input.lyDo,
      nguoiThucHienId: input.actorId,
    },
    select: { id: true },
  });

  await recordLichSuXuLy(transaction, {
    nguoiThucHienId: input.actorId,
    loaiDoiTuong: LoaiDoiTuongXuLy.TAI_KHOAN,
    doiTuongId: input.studentId,
    sinhVienLienQuanId: input.studentId,
    hanhDong: HanhDongXuLy.AP_DUNG_BIEN_PHAP,
    giaTriCu: {
      accountStatus: target.accountStatus,
      khoaDen: target.khoaDen?.toISOString() ?? null,
    },
    giaTriMoi: {
      bienPhap: input.bienPhap,
      accountStatus,
      khoaDen: khoaDen?.toISOString() ?? null,
      ...(input.noiDungBiAn && { noiDungBiAn: { ...input.noiDungBiAn } }),
      ...(input.reportId && { reportId: input.reportId }),
      cancelledMatchCount: cancelledMatches.length,
    },
    lyDo: input.lyDo,
  });

  return {
    sanctionId: sanction.id,
    bienPhap: input.bienPhap,
    studentId: input.studentId,
    accountStatus,
    khoaDen,
    sessionRevoked: accountStatus !== AccountStatus.HOAT_DONG,
    cancelledMatches,
  };
}

/** State-TaiKhoan: các chuyển trạng thái Admin được phép thực hiện. */
const ALLOWED_STATUS_TRANSITIONS: Readonly<Record<AccountStatus, readonly AccountStatus[]>> = {
  CHO_XAC_THUC: [AccountStatus.NGUNG_SU_DUNG],
  HOAT_DONG: [AccountStatus.TAM_KHOA, AccountStatus.KHOA_VINH_VIEN, AccountStatus.NGUNG_SU_DUNG],
  TAM_KHOA: [
    AccountStatus.HOAT_DONG,
    AccountStatus.TAM_KHOA,
    AccountStatus.KHOA_VINH_VIEN,
    AccountStatus.NGUNG_SU_DUNG,
  ],
  KHOA_VINH_VIEN: [AccountStatus.HOAT_DONG, AccountStatus.NGUNG_SU_DUNG],
  NGUNG_SU_DUNG: [AccountStatus.HOAT_DONG],
};

export interface AccountPolicyRepository {
  /** M10 / SEQ-28 / Constraint-07: Admin đổi trạng thái tài khoản. */
  changeAccountStatus(input: StatusChangeInput): Promise<AccountRestrictionEffects>;
  /** Job: mở khóa TAM_KHOA đã hết hạn (nguoi_thuc_hien = NULL: hệ thống). */
  unlockExpiredSuspensions(now: Date, batchSize: number): Promise<readonly string[]>;
}

export function createAccountPolicyRepository(
  client: PrismaClient = prisma
): AccountPolicyRepository {
  return {
    async changeAccountStatus(input) {
      return client.$transaction(async (transaction) => {
        const target = await loadTarget(transaction, input.studentId);
        const role = target.userRole?.role ?? UserRole.USER;
        if (input.status !== AccountStatus.HOAT_DONG && role !== UserRole.USER) {
          throw new AppError(
            409,
            'Moderators and admins must be demoted before their account is locked.',
            'TARGET_IS_STAFF'
          );
        }
        if (!ALLOWED_STATUS_TRANSITIONS[target.accountStatus].includes(input.status)) {
          throw new AppError(
            409,
            `Cannot change account status from ${target.accountStatus} to ${input.status}.`,
            'INVALID_STATUS_TRANSITION'
          );
        }

        const khoaDen = input.status === AccountStatus.TAM_KHOA ? input.khoaDen ?? null : null;
        if (input.status === AccountStatus.TAM_KHOA && !khoaDen) {
          throw new AppError(422, 'TAM_KHOA requires khoaDen.', 'SANCTION_INVALID');
        }

        await transaction.student.update({
          where: { id: input.studentId },
          data: { accountStatus: input.status, khoaDen },
        });

        // State-HoSoHenHo: ngừng sử dụng ẩn hồ sơ; kích hoạt lại đưa về BI_AN để chủ hồ sơ tự mở.
        if (input.status === AccountStatus.NGUNG_SU_DUNG) {
          await transaction.profile.updateMany({
            where: { studentId: input.studentId },
            data: { visibility: ProfileVisibility.NGUNG_SU_DUNG },
          });
        } else if (target.accountStatus === AccountStatus.NGUNG_SU_DUNG) {
          await transaction.profile.updateMany({
            where: { studentId: input.studentId, visibility: ProfileVisibility.NGUNG_SU_DUNG },
            data: { visibility: ProfileVisibility.BI_AN },
          });
        }

        const cancelledMatches =
          LOCKED_STATUSES.includes(input.status) && !LOCKED_STATUSES.includes(target.accountStatus)
            ? await cancelActiveMatchesOf(transaction, input.studentId)
            : [];

        // Thống kê (9): khóa do Admin cũng là một biện pháp đã áp dụng.
        if (input.status === AccountStatus.TAM_KHOA || input.status === AccountStatus.KHOA_VINH_VIEN) {
          await transaction.bienPhapApDung.create({
            data: {
              studentId: input.studentId,
              bienPhap: input.status === AccountStatus.TAM_KHOA
                ? BienPhapXuLy.TAM_KHOA
                : BienPhapXuLy.KHOA_VINH_VIEN,
              khoaDen,
              lyDo: input.lyDo,
              nguoiThucHienId: input.actorId,
            },
          });
        }

        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: input.actorId,
          loaiDoiTuong: LoaiDoiTuongXuLy.TAI_KHOAN,
          doiTuongId: input.studentId,
          sinhVienLienQuanId: input.studentId,
          hanhDong:
            input.status === AccountStatus.HOAT_DONG
              ? HanhDongXuLy.MO_KHOA_TAI_KHOAN
              : HanhDongXuLy.DOI_TRANG_THAI_TAI_KHOAN,
          giaTriCu: {
            accountStatus: target.accountStatus,
            khoaDen: target.khoaDen?.toISOString() ?? null,
          },
          giaTriMoi: {
            accountStatus: input.status,
            khoaDen: khoaDen?.toISOString() ?? null,
            cancelledMatchCount: cancelledMatches.length,
          },
          lyDo: input.lyDo,
        });

        return {
          studentId: input.studentId,
          accountStatus: input.status,
          khoaDen,
          sessionRevoked: input.status !== AccountStatus.HOAT_DONG,
          cancelledMatches,
        };
      });
    },

    async unlockExpiredSuspensions(now, batchSize) {
      return client.$transaction(async (transaction) => {
        // SKIP LOCKED: nhiều instance chạy job cùng lúc không xử lý trùng một tài khoản.
        const expired = await transaction.$queryRaw<Array<{ id: string; khoa_den: Date }>>`
          SELECT id::text AS id, khoa_den
          FROM public.students
          WHERE account_status = 'TAM_KHOA' AND khoa_den <= ${now}
          ORDER BY khoa_den
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        `;

        for (const student of expired) {
          await transaction.student.update({
            where: { id: student.id },
            data: { accountStatus: AccountStatus.HOAT_DONG, khoaDen: null },
          });
          await recordLichSuXuLy(transaction, {
            nguoiThucHienId: null,
            loaiDoiTuong: LoaiDoiTuongXuLy.TAI_KHOAN,
            doiTuongId: student.id,
            sinhVienLienQuanId: student.id,
            hanhDong: HanhDongXuLy.MO_KHOA_TAI_KHOAN,
            giaTriCu: {
              accountStatus: AccountStatus.TAM_KHOA,
              khoaDen: new Date(student.khoa_den).toISOString(),
            },
            giaTriMoi: { accountStatus: AccountStatus.HOAT_DONG, khoaDen: null },
            lyDo: 'Hết thời hạn tạm khóa.',
          });
        }
        return expired.map((student) => student.id);
      });
    },
  };
}

export const accountPolicyRepository = createAccountPolicyRepository();

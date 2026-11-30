import {
  AccountStatus,
  HanhDongXuLy,
  LoaiDoiTuongXuLy,
  UserRole,
  VerificationStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { recordLichSuXuLy } from '../../shared/audit/lich-su-xu-ly.js';

export interface VerificationRecord {
  studentId: string;
  studentNumber: string | null;
  universityName: string | null;
  cardStoragePath: string | null;
  status: VerificationStatus;
  reviewerId: string | null;
  rejectionReason: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
}

export interface RoleAssignment {
  userId: string;
  role: UserRole;
  updatedAt: Date;
}

export type ChangeRoleResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'account-not-active' }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'last-admin' }
  | {
      readonly kind: 'changed';
      readonly previousRole: UserRole;
      readonly assignment: RoleAssignment;
    };

export interface ReviewedVerification {
  studentId: string;
  status: VerificationStatus;
  reviewerId: string | null;
  rejectionReason: string | null;
  reviewedAt: Date | null;
}

export interface UserRepository {
  /**
   * C4 / SEQ-28 / Constraint-07: đổi quyền và ghi lich_su_xu_ly trong một transaction.
   * Khóa các dòng ADMIN (FOR UPDATE) để hai thao tác hạ quyền đồng thời không làm mất
   * ADMIN cuối cùng.
   */
  changeRole(
    actorId: string,
    userId: string,
    role: UserRole,
    reason: string
  ): Promise<ChangeRoleResult>;
  getVerificationStatus(userId: string): Promise<VerificationStatus | undefined>;
  getVerification(userId: string): Promise<VerificationRecord | undefined>;
  listPendingVerifications(): Promise<readonly VerificationRecord[]>;
  submitVerification(
    userId: string,
    cardStoragePath: string
  ): Promise<VerificationRecord | undefined>;
  /** SEQ-13 / Constraint-07: duyệt hoặc từ chối thẻ SV và ghi lich_su_xu_ly cùng transaction. */
  reviewVerification(
    userId: string,
    reviewerId: string,
    status: typeof VerificationStatus.DA_XAC_THUC | typeof VerificationStatus.TU_CHOI,
    rejectionReason?: string
  ): Promise<ReviewedVerification | undefined>;
}

export function createUserRepository(
  client: PrismaClient = prisma
): UserRepository {
  const verificationSelect = {
    studentId: true,
    studentNumber: true,
    universityName: true,
    cardStoragePath: true,
    status: true,
    reviewerId: true,
    rejectionReason: true,
    submittedAt: true,
    reviewedAt: true,
  } satisfies Prisma.VerificationSelect;

  return {
    async changeRole(actorId, userId, role, reason) {
      return client.$transaction(async (transaction) => {
        // Khóa toàn bộ dòng ADMIN trước khi đếm (C4: chặn hạ ADMIN cuối cùng khi chạy song song).
        const lockedAdmins = await transaction.$queryRaw<Array<{ user_id: string }>>`
          SELECT user_id::text AS user_id
          FROM public.user_roles
          WHERE role = 'ADMIN'
          FOR UPDATE
        `;

        const student = await transaction.student.findUnique({
          where: { id: userId },
          select: { accountStatus: true, userRole: { select: { role: true } } },
        });
        if (!student) return { kind: 'not-found' } as const;

        const previousRole = student.userRole?.role ?? UserRole.USER;
        if (previousRole === role) return { kind: 'unchanged' } as const;

        // Không cấp quyền nghiệp vụ cho tài khoản đang bị khóa/chờ xác nhận/ngừng sử dụng.
        if (role !== UserRole.USER && student.accountStatus !== AccountStatus.HOAT_DONG) {
          return { kind: 'account-not-active' } as const;
        }

        const remainingAdmins = lockedAdmins.filter((admin) => admin.user_id !== userId).length;
        if (previousRole === UserRole.ADMIN && remainingAdmins === 0) {
          return { kind: 'last-admin' } as const;
        }

        const assignment = await transaction.userRoleAssignment.upsert({
          where: { userId },
          create: { userId, role },
          update: { role },
          select: { userId: true, role: true, updatedAt: true },
        });

        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: actorId,
          loaiDoiTuong: LoaiDoiTuongXuLy.PHAN_QUYEN,
          doiTuongId: userId,
          sinhVienLienQuanId: userId,
          hanhDong: HanhDongXuLy.DOI_QUYEN,
          giaTriCu: { role: previousRole },
          giaTriMoi: { role },
          lyDo: reason,
        });

        return { kind: 'changed', previousRole, assignment } as const;
      });
    },

    async getVerificationStatus(userId) {
      const verification = await client.verification.findUnique({
        where: { studentId: userId },
        select: { status: true },
      });
      return verification?.status;
    },

    async getVerification(userId) {
      return (await client.verification.findUnique({
        where: { studentId: userId },
        select: verificationSelect,
      })) ?? undefined;
    },

    async listPendingVerifications() {
      return client.verification.findMany({
        where: { status: VerificationStatus.CHO_DUYET },
        orderBy: [{ submittedAt: 'asc' }, { studentId: 'asc' }],
        select: verificationSelect,
      });
    },

    async submitVerification(userId, cardStoragePath) {
      const result = await client.verification.updateMany({
        where: {
          studentId: userId,
          status: {
            in: [VerificationStatus.CHUA_XAC_THUC, VerificationStatus.TU_CHOI],
          },
        },
        data: {
          cardStoragePath,
          status: VerificationStatus.CHO_DUYET,
          reviewerId: null,
          rejectionReason: null,
          submittedAt: new Date(),
          reviewedAt: null,
        },
      });

      if (result.count === 0) return undefined;

      return (await client.verification.findUnique({
        where: { studentId: userId },
        select: verificationSelect,
      })) ?? undefined;
    },

    async reviewVerification(userId, reviewerId, status, rejectionReason) {
      return client.$transaction(async (transaction) => {
        const result = await transaction.verification.updateMany({
          where: { studentId: userId, status: VerificationStatus.CHO_DUYET },
          data: {
            status,
            reviewerId,
            rejectionReason: status === VerificationStatus.TU_CHOI ? rejectionReason : null,
            reviewedAt: new Date(),
          },
        });
        if (result.count === 0) return undefined;

        const reviewed = await transaction.verification.findUnique({
          where: { studentId: userId },
          select: {
            studentId: true,
            status: true,
            reviewerId: true,
            rejectionReason: true,
            reviewedAt: true,
          },
        });
        if (!reviewed) return undefined;

        // Lịch sử giữ lại cả lần duyệt cũ khi sinh viên nộp lại thẻ sau khi bị từ chối.
        await recordLichSuXuLy(transaction, {
          nguoiThucHienId: reviewerId,
          loaiDoiTuong: LoaiDoiTuongXuLy.XAC_THUC,
          doiTuongId: userId,
          sinhVienLienQuanId: userId,
          hanhDong:
            status === VerificationStatus.DA_XAC_THUC
              ? HanhDongXuLy.DUYET_XAC_THUC
              : HanhDongXuLy.TU_CHOI_XAC_THUC,
          giaTriCu: { status: VerificationStatus.CHO_DUYET },
          giaTriMoi: { status },
          lyDo: status === VerificationStatus.TU_CHOI ? (rejectionReason ?? null) : null,
        });

        return reviewed;
      });
    },
  };
}

export const userRepository = createUserRepository();

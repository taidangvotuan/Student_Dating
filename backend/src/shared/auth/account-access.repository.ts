import {
  UserRole,
  type AccountStatus,
  type PrismaClient,
  type VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma.js';

/**
 * C1, C2, m7: trạng thái tài khoản, vai trò và trạng thái xác thực đọc từ CSDL ở mỗi
 * request (qua cache ngắn hạn), không tin claim trong JWT.
 */
export interface AccountAccess {
  readonly userId: string;
  readonly accountStatus: AccountStatus;
  readonly role: UserRole;
  readonly verificationStatus: VerificationStatus | null;
}

export interface AccountAccessRepository {
  findAccountAccess(userId: string): Promise<AccountAccess | null>;
}

export function createAccountAccessRepository(
  client: PrismaClient = prisma
): AccountAccessRepository {
  return {
    async findAccountAccess(userId) {
      const student = await client.student.findUnique({
        where: { id: userId },
        select: {
          id: true,
          accountStatus: true,
          userRole: { select: { role: true } },
          verification: { select: { status: true } },
        },
      });
      if (!student) return null;

      return {
        userId: student.id,
        accountStatus: student.accountStatus,
        role: student.userRole?.role ?? UserRole.USER,
        verificationStatus: student.verification?.status ?? null,
      };
    },
  };
}

export const accountAccessRepository = createAccountAccessRepository();

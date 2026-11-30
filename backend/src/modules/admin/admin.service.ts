import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  changeAccountStatus,
  type AccountPolicyService,
} from '../account-policy/account-policy.service.js';
import type { ChangeAccountStatusBody } from '../account-policy/account-policy.schemas.js';
import {
  adminRepository,
  type AdminRepository,
} from './admin.repository.js';
import type { ListAuditLogsQuery, ListUsersQuery } from './admin.schemas.js';

export function createAdminService(
  repository: AdminRepository = adminRepository,
  accountPolicy: Pick<AccountPolicyService, 'changeAccountStatus'> = { changeAccountStatus }
) {
  // M10 / SEQ-28.
  async function listUsers(query: ListUsersQuery) {
    const { items, total } = await repository.listUsers(query);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async function getUser(userId: string) {
    const user = await repository.getUser(userId);
    if (!user) throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');
    return user;
  }

  // M10 / State-TaiKhoan / Constraint-07: khóa, mở khóa, ngừng sử dụng kèm lý do.
  async function updateUserStatus(actorId: string, userId: string, body: ChangeAccountStatusBody) {
    if (actorId === userId) {
      throw new AppError(409, 'You cannot change your own account status.', 'SELF_STATUS_CHANGE');
    }
    const result = await accountPolicy.changeAccountStatus(actorId, userId, body);
    logger.info('[Admin Service] Update user status success', {
      action: 'admin.user.status_updated',
      actorId,
      userId,
      accountStatus: result.accountStatus,
    });
    return result;
  }

  async function listAuditLogs(query: ListAuditLogsQuery) {
    return repository.listAuditLogs(query);
  }

  return { listUsers, getUser, updateUserStatus, listAuditLogs };
}

const adminService = createAdminService();

export const listUsers = adminService.listUsers;
export const getUser = adminService.getUser;
export const updateUserStatus = adminService.updateUserStatus;
export const listAuditLogs = adminService.listAuditLogs;

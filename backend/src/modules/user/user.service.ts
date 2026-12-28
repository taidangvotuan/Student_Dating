import { UserRole } from '@prisma/client';
import { adminService } from '../admin/admin.service.js';
import { userRepository } from './user.repository.js';

export function createUserService(
  repository = userRepository,
  admin: Pick<typeof adminService, 'assignRole' | 'restore'> = adminService
) {
  return {
    me(id: string, role: UserRole = UserRole.USER) {
      return { id, role, emailVerified: true };
    },
    operations: () => repository.operations(),
    assignRole: (...args: Parameters<typeof admin.assignRole>) => admin.assignRole(...args),
    restore: (...args: Parameters<typeof admin.restore>) => admin.restore(...args),
  };
}

export const userService = createUserService();

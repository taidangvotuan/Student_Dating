import { UserRole, VerificationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  userRepository,
  type UserRepository,
} from './user.repository.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  userEventBus,
  type UserEvents,
} from '../../shared/events/user.events.js';
import type { VerificationRecord } from './user.repository.js';
import {
  invalidateAccountAccess,
  type AccountAccessService,
} from '../../shared/auth/account-access.service.js';
import {
  PRIVATE_DOCUMENTS_BUCKET,
  PRIVATE_READ_URL_EXPIRES_IN_SECONDS,
  isOwnedPath,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import { PRIVATE_FOLDERS } from '../media/media.service.js';

export function createUserService(
  repository: UserRepository,
  eventBus: EventBus<UserEvents> = userEventBus,
  accountAccess: Pick<AccountAccessService, 'invalidate'> = {
    invalidate: invalidateAccountAccess,
  },
  storage: Pick<MediaStorage, 'objectExists' | 'createSignedReadUrls'> = mediaStorage
) {
  // M17: ảnh thẻ nằm trong bucket riêng tư; trả signed URL 5 phút. Bản ghi cũ còn lưu URL
  // HTTPS ngoài thì trả nguyên văn.
  async function signCardUrls(records: readonly VerificationRecord[]) {
    const paths = records
      .map((record) => record.cardStoragePath)
      .filter((path): path is string => path !== null && !path.startsWith('https://'));
    if (paths.length === 0) return new Map<string, string>();
    return storage.createSignedReadUrls(
      PRIVATE_DOCUMENTS_BUCKET,
      paths,
      PRIVATE_READ_URL_EXPIRES_IN_SECONDS
    );
  }

  function toVerificationResponse(record: VerificationRecord, urls: ReadonlyMap<string, string>) {
    const path = record.cardStoragePath;
    return {
      studentId: record.studentId,
      studentNumber: record.studentNumber,
      universityName: record.universityName,
      cardPath: path,
      cardUrl: path === null ? null : path.startsWith('https://') ? path : urls.get(path) ?? null,
      status: record.status,
      reviewerId: record.reviewerId,
      rejectionReason: record.rejectionReason,
      submittedAt: record.submittedAt,
      reviewedAt: record.reviewedAt,
    };
  }

  async function toVerificationResponses(records: readonly VerificationRecord[]) {
    const urls = await signCardUrls(records);
    return records.map((record) => toVerificationResponse(record, urls));
  }

  return {
    async getVerification(userId: string) {
      const verification = await repository.getVerification(userId);
      if (!verification) {
        throw new AppError(404, 'Verification not found.', 'VERIFICATION_NOT_FOUND');
      }
      const [response] = await toVerificationResponses([verification]);
      return response;
    },

    // M17 / SEQ-13: chỉ nhận file đã tải vào thư mục the-sinh-vien của chính sinh viên.
    async submitVerification(userId: string, cardPath: string) {
      if (!isOwnedPath(cardPath, userId, PRIVATE_FOLDERS.THE_SINH_VIEN)) {
        throw new AppError(
          422,
          'The student card must be uploaded to your own student-card folder.',
          'FILE_PATH_NOT_OWNED'
        );
      }
      const current = await repository.getVerification(userId);
      if (!current) {
        throw new AppError(404, 'Verification not found.', 'VERIFICATION_NOT_FOUND');
      }
      if (current.status === VerificationStatus.DA_XAC_THUC) {
        throw new AppError(409, 'Verified users cannot resubmit verification.', 'ALREADY_VERIFIED');
      }
      if (current.status === VerificationStatus.CHO_DUYET) {
        throw new AppError(409, 'A verification is already pending review.', 'VERIFICATION_PENDING');
      }

      if (!(await storage.objectExists(PRIVATE_DOCUMENTS_BUCKET, cardPath))) {
        throw new AppError(422, 'The uploaded student card was not found.', 'FILE_NOT_FOUND');
      }

      const submitted = await repository.submitVerification(userId, cardPath);
      if (!submitted) {
        throw new AppError(409, 'Verification could not be submitted.', 'VERIFICATION_STATE_CHANGED');
      }

      logger.info('[User Service] Submit verification success', {
        action: 'user.verification.submitted',
        userId,
        status: VerificationStatus.CHO_DUYET,
      });

      eventBus.publish('user.verification-submitted', { userId });
      const [response] = await toVerificationResponses([submitted]);
      return response;
    },

    async listPendingVerifications() {
      return toVerificationResponses(await repository.listPendingVerifications());
    },

    // C4 / SEQ-28 / Constraint-07: đổi quyền (kể cả hạ về USER) kèm lý do; repository ghi
    // lich_su_xu_ly trong cùng transaction và chặn hạ ADMIN cuối cùng.
    async assignRole(actorId: string, userId: string, role: UserRole, reason: string) {
      if (actorId === userId && role !== UserRole.ADMIN) {
        throw new AppError(409, 'You cannot downgrade your own ADMIN role.', 'SELF_DEMOTION');
      }

      const result = await repository.changeRole(actorId, userId, role, reason);
      switch (result.kind) {
        case 'not-found':
          throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');
        case 'account-not-active':
          throw new AppError(
            409,
            'Only active accounts can be granted MODERATOR or ADMIN.',
            'ACCOUNT_NOT_ACTIVE'
          );
        case 'unchanged':
          throw new AppError(409, 'The user already has this role.', 'ROLE_UNCHANGED');
        case 'last-admin':
          throw new AppError(409, 'The last ADMIN cannot be downgraded.', 'LAST_ADMIN');
        case 'changed':
          break;
      }

      // m7: vai trò được đọc từ CSDL qua cache; xóa cache để quyền mới có hiệu lực ngay.
      await accountAccess.invalidate(userId);

      logger.info('[User Service] Assign role success', {
        action: 'user.role.assigned',
        actorId,
        userId,
        previousRole: result.previousRole,
        role,
      });
      return result.assignment;
    },

    async approveVerification(reviewerId: string, userId: string) {
      const currentStatus = await repository.getVerificationStatus(userId);
      if (currentStatus === undefined) {
        throw new AppError(404, 'Verification not found.', 'VERIFICATION_NOT_FOUND');
      }
      if (currentStatus !== VerificationStatus.CHO_DUYET) {
        throw new AppError(409, 'Only pending verifications can be reviewed.', 'VERIFICATION_NOT_PENDING');
      }

      const result = await repository.reviewVerification(
        userId,
        reviewerId,
        VerificationStatus.DA_XAC_THUC
      );
      if (!result) {
        throw new AppError(409, 'Only pending verifications can be reviewed.', 'VERIFICATION_NOT_PENDING');
      }

      // C2: requireVerifiedStudent đọc trạng thái xác thực từ cache; xóa để có hiệu lực ngay.
      await accountAccess.invalidate(userId);

      logger.info('[User Service] Approve verification success', {
        action: 'user.verification.approved',
        actorId: reviewerId,
        userId,
        status: VerificationStatus.DA_XAC_THUC,
      });

      eventBus.publish('user.verification-reviewed', {
        userId,
        reviewerId,
        status: 'DA_XAC_THUC',
      });

      return result;
    },

    async rejectVerification(
      reviewerId: string,
      userId: string,
      rejectionReason: string
    ) {
      const currentStatus = await repository.getVerificationStatus(userId);
      if (currentStatus === undefined) {
        throw new AppError(404, 'Verification not found.', 'VERIFICATION_NOT_FOUND');
      }
      if (currentStatus !== VerificationStatus.CHO_DUYET) {
        throw new AppError(409, 'Only pending verifications can be reviewed.', 'VERIFICATION_NOT_PENDING');
      }

      const result = await repository.reviewVerification(
        userId,
        reviewerId,
        VerificationStatus.TU_CHOI,
        rejectionReason
      );
      if (!result) {
        throw new AppError(409, 'Only pending verifications can be reviewed.', 'VERIFICATION_NOT_PENDING');
      }

      await accountAccess.invalidate(userId);

      logger.info('[User Service] Reject verification success', {
        action: 'user.verification.rejected',
        actorId: reviewerId,
        userId,
        status: VerificationStatus.TU_CHOI,
      });

      eventBus.publish('user.verification-reviewed', {
        userId,
        reviewerId,
        status: 'TU_CHOI',
        rejectionReason,
      });

      return result;
    },
  };
}

const userService = createUserService(userRepository);

export const getVerification = userService.getVerification;
export const submitVerification = userService.submitVerification;
export const listPendingVerifications = userService.listPendingVerifications;
export const assignRole = userService.assignRole;
export const approveVerification = userService.approveVerification;
export const rejectVerification = userService.rejectVerification;

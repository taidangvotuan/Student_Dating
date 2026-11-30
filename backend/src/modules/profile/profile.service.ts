import { VerificationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  IDENTITY_FIELDS,
  isAtLeastAge,
  type IdentityField,
  type UpdateProfileBody,
  type UpdateInterestsBody,
  type UpdatePreferencesBody,
} from './profile.schemas.js';
import {
  profileRepository,
  type ProfileIdentityState,
  type ProfileRepository,
} from './profile.repository.js';
import {
  getMinimumAge,
  type SystemConfigService,
} from '../system-config/system-config.service.js';

function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** C5: chỉ coi là "sửa" khi giá trị gửi lên khác giá trị đang lưu. */
function changedIdentityFields(
  body: UpdateProfileBody,
  current: ProfileIdentityState
): IdentityField[] {
  return IDENTITY_FIELDS.filter((field) => {
    const next = body[field];
    if (next === undefined) return false;
    if (field === 'birthDate') return next !== toIsoDate(current.birthDate);
    return next !== current[field];
  });
}

export function createProfileService(
  repository: ProfileRepository,
  config: Pick<SystemConfigService, 'getMinimumAge'> = { getMinimumAge }
) {
  async function getProfile(studentId: string) {
    const profile = await repository.findProfile(studentId);

    if (!profile) {
      throw new AppError(404, 'Profile not found.');
    }

    logger.info('[Profile Service] Get profile success', {
      action: 'profile.retrieved',
      studentId,
    });
    return profile;
  }

  // SEQ-16: C5 khóa định danh khi đã xác thực, C8 kiểm tuổi tối thiểu, State-HoSoHenHo
  // chỉ cho chuyển CON_HOAT_DONG <-> BI_AN.
  async function updateProfile(studentId: string, body: UpdateProfileBody) {
    const identity = await repository.findIdentityState(studentId);
    if (!identity) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    const changedIdentity = changedIdentityFields(body, identity);
    if (
      changedIdentity.length > 0 &&
      identity.verificationStatus === VerificationStatus.DA_XAC_THUC
    ) {
      throw new AppError(
        409,
        `Verified identity fields cannot be changed: ${changedIdentity.join(', ')}.`,
        'IDENTITY_LOCKED'
      );
    }

    if (body.birthDate !== undefined && changedIdentity.includes('birthDate')) {
      const minimumAge = await config.getMinimumAge();
      if (!isAtLeastAge(body.birthDate, minimumAge)) {
        throw new AppError(
          422,
          `You must be at least ${minimumAge} years old.`,
          'UNDERAGE'
        );
      }
    }

    const updateData: Parameters<ProfileRepository['updateProfile']>[1] = {
      ...(body.fullName !== undefined && { fullName: body.fullName }),
      ...(body.birthDate !== undefined && { birthDate: new Date(body.birthDate) }),
      ...(body.gender !== undefined && { gender: body.gender }),
      ...(body.bio !== undefined && { bio: body.bio }),
      ...(body.faculty !== undefined && { faculty: body.faculty }),
      ...(body.cohort !== undefined && { cohort: body.cohort }),
      ...(body.lop !== undefined && { lop: body.lop }),
      ...(body.soDienThoai !== undefined && { soDienThoai: body.soDienThoai }),
      ...(body.connectionGoal !== undefined && { connectionGoal: body.connectionGoal }),
      ...(body.visibility !== undefined && { visibility: body.visibility }),
    };

    const updatedProfile = await repository.updateProfile(studentId, updateData);
    if (!updatedProfile) {
      throw new AppError(
        409,
        'Profile visibility is controlled by moderation and cannot be changed.',
        'PROFILE_VISIBILITY_LOCKED'
      );
    }
    logger.info('[Profile Service] Update profile success', {
      action: 'profile.updated',
      studentId,
      updatedFields: Object.keys(updateData),
    });
    return updatedProfile;
  }

  async function setInterests(
    studentId: string,
    { interestIds }: UpdateInterestsBody
  ) {
    if (!(await repository.hasProfile(studentId))) {
      throw new AppError(404, 'Profile not found.');
    }

    const uniqueIds = Array.from(new Set(interestIds));
    const validCount = await repository.countActiveInterests(uniqueIds);

    if (validCount !== uniqueIds.length) {
      throw new AppError(422, 'One or more interest IDs are invalid or inactive.');
    }

    await repository.replaceInterests(studentId, uniqueIds);
    logger.info('[Profile Service] Set interests success', {
      action: 'profile.interests.updated',
      studentId,
      interestCount: uniqueIds.length,
    });
    return getProfile(studentId);
  }

  async function upsertPreferences(studentId: string, body: UpdatePreferencesBody) {
    if (!(await repository.hasProfile(studentId))) {
      throw new AppError(404, 'Profile not found.');
    }

    const preferences = await repository.upsertPreferences(studentId, body);
    logger.info('[Profile Service] Upsert preferences success', {
      action: 'profile.preferences.updated',
      studentId,
      updatedFields: Object.keys(body),
    });
    return preferences;
  }

  async function listInterests() {
    const interests = await repository.listActiveInterests();
    logger.info('[Profile Service] List interests success', {
      action: 'profile.interests.listed',
      count: interests.length,
    });
    return interests;
  }

  return {
    getProfile,
    updateProfile,
    setInterests,
    upsertPreferences,
    listInterests,
  };
}

const profileService = createProfileService(profileRepository);

export const getProfile = profileService.getProfile;
export const updateProfile = profileService.updateProfile;
export const setInterests = profileService.setInterests;
export const upsertPreferences = profileService.upsertPreferences;
export const listInterests = profileService.listInterests;

import { VerificationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  IDENTITY_FIELDS,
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

/** C5: chỉ coi là "sửa" khi giá trị gửi lên khác giá trị đang lưu. */
function changedIdentityFields(
  body: UpdateProfileBody,
  current: ProfileIdentityState
): IdentityField[] {
  return IDENTITY_FIELDS.filter((field) => {
    const next = body[field];
    if (next === undefined) return false;
    return next !== current[field];
  });
}

export function createProfileService(repository: ProfileRepository) {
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

  // C5 khóa các trường định danh còn có thể sửa sau xác thực; State-HoSoHenHo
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

    const updateData: Parameters<ProfileRepository['updateProfile']>[1] = {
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

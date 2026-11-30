import { VerificationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  IDENTITY_FIELDS,
  isAtLeastAge,
  roundCoordinate,
  type IdentityField,
  type UpdateLocationBody,
  type UpdateProfileBody,
  type UpdateInterestsBody,
} from './profile.schemas.js';
import {
  profileRepository,
  type ProfileIdentityState,
  type ProfileRepository,
} from './profile.repository.js';
import {
  ageFromBirthDate,
  parsePrivacySettings,
  toPublicProfile,
  type UpdatePrivacyBody,
} from './profile.privacy.js';
import {
  getMinimumAge,
  type SystemConfigService,
} from '../system-config/system-config.service.js';
import {
  contentPolicy as defaultContentPolicy,
  type ContentPolicyService,
} from '../../shared/content-policy/content-policy.service.js';
import {
  MEDIA_BUCKET,
  MEDIA_READ_URL_EXPIRES_IN_SECONDS,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';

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

/** Khoảng cách great-circle (km), làm tròn 1 chữ số như feed. */
function distanceKm(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number }
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export interface ProfileServiceDependencies {
  readonly contentPolicy: Pick<ContentPolicyService, 'assertAllowed'>;
  readonly storage: Pick<MediaStorage, 'createSignedReadUrls'>;
}

export function createProfileService(
  repository: ProfileRepository,
  config: Pick<SystemConfigService, 'getMinimumAge'> = { getMinimumAge },
  dependencies: ProfileServiceDependencies = {
    contentPolicy: defaultContentPolicy,
    storage: mediaStorage,
  }
) {
  async function signPhotoPaths(paths: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (paths.length === 0) return new Map();
    try {
      return await dependencies.storage.createSignedReadUrls(
        MEDIA_BUCKET,
        paths,
        MEDIA_READ_URL_EXPIRES_IN_SECONDS
      );
    } catch (error) {
      logger.error('[Profile Service] Sign photo URLs failed', {
        action: 'profile.photos.sign_failed',
        count: paths.length,
        error: error instanceof Error ? error.message : String(error),
      });
      return new Map();
    }
  }

  async function getProfile(studentId: string) {
    const profile = await repository.findProfile(studentId);

    if (!profile) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    const urls = await signPhotoPaths(profile.anhHoSo.map((photo) => photo.duongDan));
    logger.info('[Profile Service] Get profile success', {
      action: 'profile.retrieved',
      studentId,
    });
    return {
      ...profile,
      cauHinhHienThi: parsePrivacySettings(profile.cauHinhHienThi),
      anhHoSo: profile.anhHoSo.map((photo) => ({ ...photo, url: urls.get(photo.duongDan) ?? null })),
    };
  }

  // SEQ-16: C5 khóa định danh khi đã xác thực, C8 kiểm tuổi tối thiểu, M4 lọc nội dung,
  // M5 giới thiệu vào hàng đợi kiểm duyệt, State-HoSoHenHo chỉ cho CON_HOAT_DONG <-> BI_AN.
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

    await dependencies.contentPolicy.assertAllowed([
      { field: 'bio', text: body.bio },
      { field: 'connectionGoal', text: body.connectionGoal },
    ]);

    const updateData: Parameters<ProfileRepository['updateProfile']>[1] = {
      ...(body.fullName !== undefined && { fullName: body.fullName }),
      ...(body.birthDate !== undefined && { birthDate: new Date(body.birthDate) }),
      ...(body.gender !== undefined && { gender: body.gender }),
      ...(body.faculty !== undefined && { faculty: body.faculty }),
      ...(body.cohort !== undefined && { cohort: body.cohort }),
      ...(body.lop !== undefined && { lop: body.lop }),
      ...(body.soDienThoai !== undefined && { soDienThoai: body.soDienThoai }),
      ...(body.connectionGoal !== undefined && { connectionGoal: body.connectionGoal }),
      ...(body.visibility !== undefined && { visibility: body.visibility }),
    };
    // M5: chuỗi rỗng = xóa giới thiệu (không cần duyệt); nội dung mới vào hàng đợi.
    const bioSubmission =
      body.bio === undefined ? undefined : body.bio === '' ? null : body.bio;

    const updatedProfile = await repository.updateProfile(studentId, updateData, bioSubmission);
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
      updatedFields: [
        ...Object.keys(updateData),
        ...(bioSubmission !== undefined ? ['bio'] : []),
      ],
      bioQueuedForReview: typeof bioSubmission === 'string',
    });
    return updatedProfile;
  }

  async function setInterests(
    studentId: string,
    { interestIds }: UpdateInterestsBody
  ) {
    if (!(await repository.hasProfile(studentId))) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    const uniqueIds = Array.from(new Set(interestIds));
    const validCount = await repository.countActiveInterests(uniqueIds);

    if (validCount !== uniqueIds.length) {
      throw new AppError(422, 'One or more interest IDs are invalid or inactive.', 'INTEREST_INVALID');
    }

    await repository.replaceInterests(studentId, uniqueIds);
    logger.info('[Profile Service] Set interests success', {
      action: 'profile.interests.updated',
      studentId,
      interestCount: uniqueIds.length,
    });
    return getProfile(studentId);
  }

  // M11: danh mục kèm nhóm sở thích để client hiển thị theo nhóm.
  async function listInterests() {
    const interests = await repository.listActiveInterests();
    logger.info('[Profile Service] List interests success', {
      action: 'profile.interests.listed',
      count: interests.length,
    });
    return interests.map((interest) => ({
      id: interest.id,
      name: interest.name,
      group: interest.nhomSoThich,
    }));
  }

  // M14 / SEQ-18: lưu vị trí đã làm tròn ~1 km.
  async function setLocation(studentId: string, body: UpdateLocationBody) {
    if (!(await repository.hasProfile(studentId))) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }
    const latitude = roundCoordinate(body.latitude);
    const longitude = roundCoordinate(body.longitude);
    await repository.upsertLocation(studentId, latitude, longitude);
    logger.info('[Profile Service] Set location success', {
      action: 'profile.location.updated',
      studentId,
    });
    return { latitude, longitude };
  }

  async function clearLocation(studentId: string) {
    await repository.deleteLocation(studentId);
    logger.info('[Profile Service] Clear location success', {
      action: 'profile.location.cleared',
      studentId,
    });
    return { latitude: null, longitude: null };
  }

  // M15 / Constraint-06: cập nhật từng cờ hiển thị, giữ nguyên các cờ không gửi.
  async function updatePrivacy(studentId: string, body: UpdatePrivacyBody) {
    const stored = await repository.findPrivacy(studentId);
    if (stored === undefined) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }
    const current = parsePrivacySettings(stored);
    const next = { ...current };
    for (const [field, value] of Object.entries(body) as Array<[keyof typeof current, boolean | undefined]>) {
      if (value !== undefined) next[field] = value;
    }
    await repository.updatePrivacy(studentId, next);
    logger.info('[Profile Service] Update privacy success', {
      action: 'profile.privacy.updated',
      studentId,
      updatedFields: Object.keys(body),
    });
    return next;
  }

  // M15 / Constraint-06: hồ sơ người khác chỉ gồm trường được bật và ảnh đã duyệt (M5).
  async function getPublicProfile(viewerId: string, targetId: string) {
    const record = await repository.findPublicProfile(viewerId, targetId);
    if (!record) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    const settings = parsePrivacySettings(record.privacy);
    const urls = await signPhotoPaths(record.photoPaths);
    const photoUrls = record.photoPaths
      .map((path) => urls.get(path))
      .filter((url): url is string => url !== undefined);

    const publicProfile = toPublicProfile(
      {
        studentId: record.studentId,
        fullName: record.fullName,
        age: ageFromBirthDate(record.birthDate),
        gender: record.gender,
        faculty: record.faculty,
        cohort: record.cohort,
        lop: record.lop,
        bio: record.bio,
        connectionGoal: record.connectionGoal,
        interests: record.interests,
        distanceKm:
          record.location && record.viewerLocation
            ? distanceKm(record.viewerLocation, record.location)
            : null,
        avatarUrl: photoUrls[0] ?? null,
      },
      settings
    );
    return { ...publicProfile, photos: photoUrls, matched: record.matched };
  }

  return {
    getProfile,
    updateProfile,
    setInterests,
    listInterests,
    setLocation,
    clearLocation,
    updatePrivacy,
    getPublicProfile,
  };
}

const profileService = createProfileService(profileRepository);

export const getProfile = profileService.getProfile;
export const updateProfile = profileService.updateProfile;
export const setInterests = profileService.setInterests;
export const listInterests = profileService.listInterests;
export const setLocation = profileService.setLocation;
export const clearLocation = profileService.clearLocation;
export const updatePrivacy = profileService.updatePrivacy;
export const getPublicProfile = profileService.getPublicProfile;

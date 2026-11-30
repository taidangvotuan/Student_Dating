import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  discoveryRepository,
  type DiscoveryRepository,
} from './discovery.repository.js';
import type { DiscoveryFeedRow } from './discovery.queries.js';
import type { UpdateDiscoveryCriteria } from './discovery.schemas.js';
import {
  getSystemConfigValue,
  type SystemConfigService,
} from '../system-config/system-config.service.js';
import {
  MEDIA_BUCKET,
  MEDIA_READ_URL_EXPIRES_IN_SECONDS,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import {
  parsePrivacySettings,
  toPublicProfile,
  type PublicProfile,
} from '../profile/profile.privacy.js';

export interface DiscoveryServiceDependencies {
  readonly config: Pick<SystemConfigService, 'getValue'>;
  readonly storage: Pick<MediaStorage, 'createSignedReadUrls'>;
}

export function createDiscoveryService(
  repository: DiscoveryRepository,
  dependencies: DiscoveryServiceDependencies = {
    config: { getValue: getSystemConfigValue },
    storage: mediaStorage,
  }
) {
  async function loadSearchCriteria(studentId: string) {
    const criteria = await repository.findSearchCriteria(studentId);

    if (!criteria) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    return criteria;
  }

  async function getSearchCriteria(studentId: string) {
    const criteria = await loadSearchCriteria(studentId);
    logger.info('[Discovery Service] Get search criteria success', {
      action: 'discovery.criteria.retrieved',
      studentId,
    });
    return criteria;
  }

  // M13 / SEQ-18: nơi duy nhất ghi search_preferences (PUT /api/profile/preferences gọi lại).
  async function updateSearchCriteria(
    studentId: string,
    criteria: UpdateDiscoveryCriteria
  ) {
    const currentCriteria = await loadSearchCriteria(studentId);
    const minAge = criteria.minAge ?? currentCriteria.minAge;
    const maxAge = criteria.maxAge ?? currentCriteria.maxAge;

    if (minAge > maxAge) {
      throw new AppError(422, 'minAge cannot be greater than maxAge.', 'CRITERIA_INVALID');
    }

    if (criteria.interestIds && criteria.interestIds.length > 0) {
      const uniqueIds = [...new Set(criteria.interestIds)];
      if ((await repository.countActiveInterests(uniqueIds)) !== uniqueIds.length) {
        throw new AppError(422, 'One or more interest IDs are invalid or inactive.', 'INTEREST_INVALID');
      }
    }

    const updatedCriteria = await repository.updateSearchCriteria(studentId, criteria);
    logger.info('[Discovery Service] Update search criteria success', {
      action: 'discovery.criteria.updated',
      studentId,
      updatedFields: Object.keys(criteria),
    });
    return updatedCriteria;
  }

  // M5: chỉ ảnh đã duyệt, ký URL theo lô cho cả trang.
  async function signAvatars(rows: readonly DiscoveryFeedRow[]) {
    const paths = rows.map((row) => row.avatarPath).filter((path): path is string => path !== null);
    if (paths.length === 0) return new Map<string, string>();
    try {
      return await dependencies.storage.createSignedReadUrls(
        MEDIA_BUCKET,
        paths,
        MEDIA_READ_URL_EXPIRES_IN_SECONDS
      );
    } catch (error) {
      // Feed vẫn dùng được khi kho ảnh lỗi; ảnh hiển thị mặc định ở client.
      logger.error('[Discovery Service] Sign avatar URLs failed', {
        action: 'discovery.avatars.failed',
        count: paths.length,
        error: error instanceof Error ? error.message : String(error),
      });
      return new Map<string, string>();
    }
  }

  async function getDiscoveryFeed(studentId: string, limit: number, offset: number) {
    const criteria = await loadSearchCriteria(studentId);
    const viewer = await repository.findViewerContext(studentId);

    if (!viewer) {
      throw new AppError(404, 'Profile not found.', 'PROFILE_NOT_FOUND');
    }

    // M11: trọng số xếp hạng đọc từ cấu hình. M14: không có vị trí thì query tự bỏ qua
    // tiêu chí khoảng cách (không còn trả 422).
    const weights = await dependencies.config.getValue('trong_so_xep_hang');
    const rows = await repository.findFeed(studentId, criteria, weights, limit + 1, offset);
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const avatarUrls = await signAvatars(pageRows);

    // M15 / Constraint-06: mỗi hồ sơ chỉ trả các trường chủ hồ sơ cho phép.
    const items: PublicProfile[] = pageRows.map((row) =>
      toPublicProfile(
        {
          studentId: row.studentId,
          fullName: row.fullName,
          age: row.age,
          gender: row.gender,
          faculty: row.faculty,
          cohort: row.cohort,
          lop: row.lop,
          bio: row.bio,
          connectionGoal: row.connectionGoal,
          interests: row.interests,
          distanceKm: row.distanceKm,
          avatarUrl: row.avatarPath ? avatarUrls.get(row.avatarPath) ?? null : null,
        },
        parsePrivacySettings(row.privacy)
      )
    );

    logger.info('[Discovery Service] Get discovery feed success', {
      action: 'discovery.feed.retrieved',
      studentId,
      limit,
      offset,
      returnedCount: items.length,
      hasMore,
      distanceIgnored:
        criteria.maxDistanceKm !== null && (viewer.latitude === null || viewer.longitude === null),
    });
    return { items, hasMore };
  }

  return { getSearchCriteria, updateSearchCriteria, getDiscoveryFeed };
}

const discoveryService = createDiscoveryService(discoveryRepository);

export const getDiscoveryFeed = discoveryService.getDiscoveryFeed;
export const getSearchCriteria = discoveryService.getSearchCriteria;
export const updateSearchCriteria = discoveryService.updateSearchCriteria;

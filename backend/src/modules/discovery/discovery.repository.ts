import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import {
  buildDiscoveryFeedQuery,
  buildViewerContextQuery,
  type DiscoveryFeedRow,
  type DiscoveryRankingWeights,
  type DiscoverySearchCriteria,
  type ViewerDiscoveryContext,
} from './discovery.queries.js';
import type { UpdateDiscoveryCriteria } from './discovery.schemas.js';

export interface DiscoveryRepository {
  findViewerContext(studentId: string): Promise<ViewerDiscoveryContext | null>;
  findSearchCriteria(studentId: string): Promise<DiscoverySearchCriteria | null>;
  countActiveInterests(interestIds: readonly string[]): Promise<number>;
  updateSearchCriteria(
    studentId: string,
    criteria: UpdateDiscoveryCriteria
  ): Promise<DiscoverySearchCriteria>;
  findFeed(
    studentId: string,
    criteria: DiscoverySearchCriteria,
    weights: DiscoveryRankingWeights,
    limit: number,
    offset: number
  ): Promise<DiscoveryFeedRow[]>;
}

const defaultSearchCriteria: DiscoverySearchCriteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  preferredCohort: null,
  preferredLop: null,
  interestIds: [],
  maxDistanceKm: null,
  verifiedOnly: true,
};

interface StoredPreference {
  readonly minAge: number;
  readonly maxAge: number;
  readonly preferredGender: string | null;
  readonly preferredFaculty: string | null;
  readonly preferredCohort: string | null;
  readonly preferredLop: string | null;
  readonly maxDistanceKm: number | null;
  readonly verifiedOnly: boolean;
}

function toDiscoverySearchCriteria(
  preference: StoredPreference | null,
  interestIds: readonly string[]
): DiscoverySearchCriteria {
  return preference
    ? {
        minAge: preference.minAge,
        maxAge: preference.maxAge,
        preferredGender: preference.preferredGender,
        preferredFaculty: preference.preferredFaculty,
        preferredCohort: preference.preferredCohort,
        preferredLop: preference.preferredLop,
        interestIds,
        maxDistanceKm: preference.maxDistanceKm,
        verifiedOnly: preference.verifiedOnly,
      }
    : { ...defaultSearchCriteria, interestIds };
}

export function createDiscoveryRepository(
  client: PrismaClient = prisma
): DiscoveryRepository {
  return {
    async findViewerContext(studentId) {
      const [viewer] = await client.$queryRaw<ViewerDiscoveryContext[]>(
        buildViewerContextQuery(studentId)
      );
      return viewer ?? null;
    },

    async findSearchCriteria(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: {
          searchPreference: true,
          tieuChiSoThich: { select: { interestId: true }, orderBy: { interestId: 'asc' } },
        },
      });
      return profile
        ? toDiscoverySearchCriteria(
            profile.searchPreference,
            profile.tieuChiSoThich.map((item) => item.interestId)
          )
        : null;
    },

    countActiveInterests(interestIds) {
      if (interestIds.length === 0) return Promise.resolve(0);
      return client.interest.count({ where: { id: { in: [...interestIds] }, isActive: true } });
    },

    async updateSearchCriteria(studentId, criteria) {
      const { interestIds, ...preference } = criteria;
      return client.$transaction(async (transaction) => {
        const saved = await transaction.searchPreference.upsert({
          where: { studentId },
          create: { studentId, ...preference },
          update: preference,
        });

        // M13: danh sách sở thích trong tiêu chí được thay thế toàn bộ khi gửi lên.
        if (interestIds !== undefined) {
          await transaction.tieuChiSoThich.deleteMany({ where: { studentId } });
          if (interestIds.length > 0) {
            await transaction.tieuChiSoThich.createMany({
              data: [...new Set(interestIds)].map((interestId) => ({ studentId, interestId })),
            });
          }
        }

        const storedInterests = await transaction.tieuChiSoThich.findMany({
          where: { studentId },
          select: { interestId: true },
          orderBy: { interestId: 'asc' },
        });
        return toDiscoverySearchCriteria(saved, storedInterests.map((item) => item.interestId));
      });
    },

    findFeed(studentId, criteria, weights, limit, offset) {
      return client.$queryRaw<DiscoveryFeedRow[]>(
        buildDiscoveryFeedQuery(studentId, criteria, weights, limit, offset)
      );
    },
  };
}

export const discoveryRepository = createDiscoveryRepository();

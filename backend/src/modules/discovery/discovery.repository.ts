import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import {
  buildDiscoveryFeedQuery,
  type DiscoverySearchCriteria,
  type DiscoveryFeedRow,
} from "./discovery.queries.js";
import { AppError } from "../../shared/errors/AppError.js";
import type { UpdateDiscoveryCriteria } from "./discovery.schemas.js";

export interface DiscoveryRepository {
  findSearchCriteria(
    studentId: string,
  ): Promise<DiscoverySearchCriteria | null>;
  updateSearchCriteria(
    studentId: string,
    criteria: UpdateDiscoveryCriteria,
  ): Promise<DiscoverySearchCriteria>;
  findFeed(
    studentId: string,
    criteria: DiscoverySearchCriteria,
    limit: number,
    offset: number,
  ): Promise<DiscoveryFeedRow[]>;
}

const defaultSearchCriteria: DiscoverySearchCriteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  maxDistanceKm: null,
  verifiedOnly: true,
  preferredCohort: null,
  interestIds: [],
};

function toDiscoverySearchCriteria(
  preference: {
    readonly minAge: number;
    readonly maxAge: number;
    readonly preferredGender: string | null;
    readonly preferredFaculty: string | null;
  } | null,
): DiscoverySearchCriteria {
  return preference
    ? {
        minAge: preference.minAge,
        maxAge: preference.maxAge,
        preferredGender: preference.preferredGender,
        preferredFaculty: preference.preferredFaculty,
        maxDistanceKm: null,
        verifiedOnly: true,
      }
    : defaultSearchCriteria;
}

export function createDiscoveryRepository(
  client: PrismaClient = prisma,
): DiscoveryRepository {
  return {
    async findSearchCriteria(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: { searchPreference: true },
      });
      if (!profile) return null;
      const [extra] = await client.$queryRaw<
        { preferredCohort: string | null; interestIds: string[] }[]
      >`
        SELECT preferred_cohort AS "preferredCohort", interest_ids AS "interestIds"
        FROM student_private.discovery_preferences WHERE student_id = ${studentId}::uuid
      `;
      return {
        ...toDiscoverySearchCriteria(profile.searchPreference),
        preferredCohort: extra?.preferredCohort ?? null,
        interestIds: extra?.interestIds ?? [],
      };
    },

    async updateSearchCriteria(studentId, criteria) {
      return client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT student_id FROM public.profiles WHERE student_id = ${studentId}::uuid FOR UPDATE`;
        const { preferredCohort, interestIds, ...base } = criteria;
        if (interestIds?.length) {
          const count = await tx.interest.count({
            where: { id: { in: interestIds }, isActive: true },
          });
          if (count !== interestIds.length)
            throw new AppError(422, "An interest is unavailable.");
        }
        const current = await tx.searchPreference.findUnique({
          where: { studentId },
        });
        if (
          (base.minAge ?? current?.minAge ?? 18) >
          (base.maxAge ?? current?.maxAge ?? 100)
        ) {
          throw new AppError(422, "minAge cannot be greater than maxAge.");
        }
        const preference = await tx.searchPreference.upsert({
          where: { studentId },
          create: { studentId, ...base },
          update: base,
        });
        await tx.$executeRaw`INSERT INTO student_private.discovery_preferences (student_id) VALUES (${studentId}::uuid) ON CONFLICT DO NOTHING`;
        if (preferredCohort !== undefined)
          await tx.$executeRaw`UPDATE student_private.discovery_preferences SET preferred_cohort = ${preferredCohort} WHERE student_id = ${studentId}::uuid`;
        if (interestIds !== undefined)
          await tx.$executeRaw(
            Prisma.sql`UPDATE student_private.discovery_preferences SET interest_ids = ${interestIds}::uuid[] WHERE student_id = ${studentId}::uuid`,
          );
        const [extra] = await tx.$queryRaw<
          { preferredCohort: string | null; interestIds: string[] }[]
        >`
          SELECT preferred_cohort AS "preferredCohort", interest_ids AS "interestIds" FROM student_private.discovery_preferences WHERE student_id = ${studentId}::uuid
        `;
        return {
          ...toDiscoverySearchCriteria(preference),
          preferredCohort: extra?.preferredCohort ?? null,
          interestIds: extra?.interestIds ?? [],
        };
      });
    },

    findFeed(studentId, criteria, limit, offset) {
      return client.$queryRaw<DiscoveryFeedRow[]>(
        buildDiscoveryFeedQuery(studentId, criteria, limit, offset),
      );
    },
  };
}

export const discoveryRepository = createDiscoveryRepository();

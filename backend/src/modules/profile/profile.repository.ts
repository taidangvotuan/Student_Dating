import {
  Prisma,
  ProfileVisibility,
  type Interest,
  type VerificationStatus,
} from '@prisma/client';
import type { PrismaClient, SearchPreference } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import type { UpdatePreferencesBody } from './profile.schemas.js';

const profileDetailsInclude = {
  profileInterests: {
    where: { isVisible: true },
    include: {
      interest: {
        select: { id: true, name: true },
      },
    },
  },
  searchPreference: true,
  student: {
    select: {
      accountStatus: true,
      verification: {
        select: {
          status: true,
          universityName: true,
        },
      },
    },
  },
} satisfies Prisma.ProfileInclude;

const updatedProfileInclude = {
  profileInterests: {
    where: { isVisible: true },
    include: {
      interest: { select: { id: true, name: true } },
    },
  },
  searchPreference: true,
} satisfies Prisma.ProfileInclude;

export type ProfileDetails = Prisma.ProfileGetPayload<{
  include: typeof profileDetailsInclude;
}>;

export type UpdatedProfile = Prisma.ProfileGetPayload<{
  include: typeof updatedProfileInclude;
}>;

export interface ProfileUpdate {
  readonly fullName?: string;
  readonly birthDate?: Date;
  readonly gender?: string;
  readonly bio?: string;
  readonly faculty?: string;
  readonly cohort?: string;
  readonly lop?: string;
  readonly soDienThoai?: string | null;
  readonly connectionGoal?: string;
  readonly visibility?: ProfileVisibility;
}

/** C5: giá trị định danh hiện tại và trạng thái xác thực để quyết định có khóa sửa hay không. */
export interface ProfileIdentityState {
  readonly verificationStatus: VerificationStatus | null;
  readonly fullName: string;
  readonly birthDate: Date;
  readonly gender: string | null;
  readonly faculty: string | null;
  readonly cohort: string | null;
  readonly lop: string | null;
}

/** State-HoSoHenHo: sinh viên chỉ tự chuyển giữa CON_HOAT_DONG và BI_AN. */
export const USER_CONTROLLED_VISIBILITIES: readonly ProfileVisibility[] = [
  ProfileVisibility.CON_HOAT_DONG,
  ProfileVisibility.BI_AN,
];

export interface ProfileRepository {
  findProfile(studentId: string): Promise<ProfileDetails | null>;
  hasProfile(studentId: string): Promise<boolean>;
  findIdentityState(studentId: string): Promise<ProfileIdentityState | null>;
  /**
   * Trả về null khi data.visibility được gửi nhưng trạng thái hiện tại không nằm trong
   * USER_CONTROLLED_VISIBILITIES (vd. BI_KHOA do kiểm duyệt viên đặt).
   */
  updateProfile(studentId: string, data: ProfileUpdate): Promise<UpdatedProfile | null>;
  countActiveInterests(interestIds: readonly string[]): Promise<number>;
  replaceInterests(studentId: string, interestIds: readonly string[]): Promise<void>;
  upsertPreferences(
    studentId: string,
    preferences: UpdatePreferencesBody
  ): Promise<SearchPreference>;
  listActiveInterests(): Promise<Array<Pick<Interest, 'id' | 'name'>>>;
}

export function createProfileRepository(
  client: PrismaClient = prisma
): ProfileRepository {
  return {
    findProfile(studentId) {
      return client.profile.findUnique({
        where: { studentId },
        include: profileDetailsInclude,
      });
    },

    async hasProfile(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: { studentId: true },
      });
      return profile !== null;
    },

    async findIdentityState(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: {
          fullName: true,
          birthDate: true,
          gender: true,
          faculty: true,
          cohort: true,
          lop: true,
          student: { select: { verification: { select: { status: true } } } },
        },
      });
      if (!profile) return null;

      return {
        verificationStatus: profile.student.verification?.status ?? null,
        fullName: profile.fullName,
        birthDate: profile.birthDate,
        gender: profile.gender,
        faculty: profile.faculty,
        cohort: profile.cohort,
        lop: profile.lop,
      };
    },

    async updateProfile(studentId, data) {
      // C5 / State-HoSoHenHo: điều kiện trạng thái nguồn nằm trong cùng câu UPDATE để hồ sơ
      // BI_KHOA/NGUNG_SU_DUNG không tự mở lại được, kể cả khi có request đồng thời.
      const where: Prisma.ProfileWhereInput =
        data.visibility === undefined
          ? { studentId }
          : { studentId, visibility: { in: [...USER_CONTROLLED_VISIBILITIES] } };

      return client.$transaction(async (transaction) => {
        const result = await transaction.profile.updateMany({ where, data });
        if (result.count === 0) return null;

        return transaction.profile.findUnique({
          where: { studentId },
          include: updatedProfileInclude,
        });
      });
    },

    countActiveInterests(interestIds) {
      if (interestIds.length === 0) return Promise.resolve(0);

      return client.interest.count({
        where: {
          id: { in: [...interestIds] },
          isActive: true,
        },
      });
    },

    async replaceInterests(studentId, interestIds) {
      await client.$transaction(async (transaction) => {
        await transaction.profileInterest.deleteMany({
          where: { studentId },
        });

        if (interestIds.length > 0) {
          await transaction.profileInterest.createMany({
            data: interestIds.map((interestId) => ({
              studentId,
              interestId,
              isVisible: true,
            })),
          });
        }
      });
    },

    upsertPreferences(studentId, preferences) {
      return client.searchPreference.upsert({
        where: { studentId },
        create: {
          studentId,
          ...preferences,
        },
        update: {
          ...preferences,
        },
      });
    },

    listActiveInterests() {
      return client.interest.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      });
    },
  };
}

export const profileRepository = createProfileRepository();

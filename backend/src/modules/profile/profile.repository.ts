import {
  MatchStatus,
  Prisma,
  ProfileVisibility,
  AccountStatus,
  TrangThaiDuyet,
  type VerificationStatus,
} from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import type { PrivacySettings } from './profile.privacy.js';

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
  location: { select: { latitude: true, longitude: true, updatedAt: true } },
  // M5: chủ hồ sơ thấy mọi ảnh của mình kèm trạng thái duyệt.
  anhHoSo: {
    orderBy: { thuTu: 'asc' },
    select: {
      id: true,
      duongDan: true,
      thuTu: true,
      laAnhDaiDien: true,
      trangThaiDuyet: true,
      lyDoDuyet: true,
      createdAt: true,
    },
  },
  // M5: lần gửi giới thiệu gần nhất (chờ duyệt hoặc bị từ chối kèm lý do).
  kiemDuyetGioiThieu: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { id: true, noiDung: true, trangThai: true, lyDoDuyet: true, createdAt: true },
  },
  student: {
    select: {
      accountStatus: true,
      khoaDen: true,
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
  kiemDuyetGioiThieu: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { id: true, noiDung: true, trangThai: true, lyDoDuyet: true, createdAt: true },
  },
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

/** Dữ liệu thô để dựng hồ sơ công khai (M15); service áp dụng cấu hình hiển thị. */
export interface PublicProfileRecord {
  readonly studentId: string;
  readonly fullName: string;
  readonly birthDate: Date;
  readonly gender: string | null;
  readonly faculty: string | null;
  readonly cohort: string | null;
  readonly lop: string | null;
  readonly bio: string | null;
  readonly connectionGoal: string | null;
  readonly privacy: unknown;
  readonly interests: readonly string[];
  readonly photoPaths: readonly string[];
  readonly location: { readonly latitude: number; readonly longitude: number } | null;
  readonly matched: boolean;
  readonly viewerLocation: { readonly latitude: number; readonly longitude: number } | null;
}

export interface ProfileRepository {
  findProfile(studentId: string): Promise<ProfileDetails | null>;
  hasProfile(studentId: string): Promise<boolean>;
  findIdentityState(studentId: string): Promise<ProfileIdentityState | null>;
  /**
   * Trả về null khi data.visibility được gửi nhưng trạng thái hiện tại không nằm trong
   * USER_CONTROLLED_VISIBILITIES (vd. BI_KHOA do kiểm duyệt viên đặt).
   * bioSubmission: undefined = không đổi; null = xóa giới thiệu; chuỗi = gửi kiểm duyệt (M5).
   */
  updateProfile(
    studentId: string,
    data: ProfileUpdate,
    bioSubmission?: string | null
  ): Promise<UpdatedProfile | null>;
  countActiveInterests(interestIds: readonly string[]): Promise<number>;
  replaceInterests(studentId: string, interestIds: readonly string[]): Promise<void>;
  listActiveInterests(): Promise<
    Array<{ id: string; name: string; nhomSoThich: { id: string; ten: string } | null }>
  >;
  /** M14: lưu vị trí đã làm tròn. */
  upsertLocation(studentId: string, latitude: number, longitude: number): Promise<void>;
  deleteLocation(studentId: string): Promise<void>;
  /** M15: ghi toàn bộ cấu hình hiển thị. */
  updatePrivacy(studentId: string, settings: PrivacySettings): Promise<void>;
  findPrivacy(studentId: string): Promise<unknown | undefined>;
  /**
   * M15: hồ sơ người khác. null nếu không tồn tại, bị chặn hai chiều, hoặc không hiển thị
   * (không CON_HOAT_DONG/HOAT_DONG) và hai bên không còn match.
   */
  findPublicProfile(viewerId: string, targetId: string): Promise<PublicProfileRecord | null>;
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

    async updateProfile(studentId, data, bioSubmission) {
      // C5 / State-HoSoHenHo: điều kiện trạng thái nguồn nằm trong cùng câu UPDATE để hồ sơ
      // BI_KHOA/NGUNG_SU_DUNG không tự mở lại được, kể cả khi có request đồng thời.
      const where: Prisma.ProfileWhereInput =
        data.visibility === undefined
          ? { studentId }
          : { studentId, visibility: { in: [...USER_CONTROLLED_VISIBILITIES] } };

      return client.$transaction(async (transaction) => {
        const profileData: Prisma.ProfileUpdateManyMutationInput = {
          ...data,
          ...(bioSubmission === null && { bio: null }),
        };
        const result = await transaction.profile.updateMany({ where, data: profileData });
        if (result.count === 0) return null;

        if (bioSubmission === null) {
          // Xóa giới thiệu không cần duyệt; bỏ luôn bản đang chờ.
          await transaction.kiemDuyetGioiThieu.deleteMany({
            where: { studentId, trangThai: TrangThaiDuyet.CHO_DUYET },
          });
        } else if (typeof bioSubmission === 'string') {
          // M5 / SEQ-27: giới thiệu mới vào hàng đợi; profiles.bio giữ bản đã duyệt.
          const pending = await transaction.kiemDuyetGioiThieu.findFirst({
            where: { studentId, trangThai: TrangThaiDuyet.CHO_DUYET },
            select: { id: true },
          });
          if (pending) {
            await transaction.kiemDuyetGioiThieu.update({
              where: { id: pending.id },
              data: { noiDung: bioSubmission },
            });
          } else {
            await transaction.kiemDuyetGioiThieu.create({
              data: { studentId, noiDung: bioSubmission },
            });
          }
        }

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

    listActiveInterests() {
      return client.interest.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          nhomSoThich: { select: { id: true, ten: true } },
        },
        orderBy: { name: 'asc' },
      });
    },

    async upsertLocation(studentId, latitude, longitude) {
      await client.profileLocation.upsert({
        where: { studentId },
        create: { studentId, latitude, longitude },
        update: { latitude, longitude },
      });
    },

    async deleteLocation(studentId) {
      await client.profileLocation.deleteMany({ where: { studentId } });
    },

    async updatePrivacy(studentId, settings) {
      await client.profile.update({
        where: { studentId },
        data: { cauHinhHienThi: { ...settings } },
      });
    },

    async findPrivacy(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: { cauHinhHienThi: true },
      });
      return profile?.cauHinhHienThi;
    },

    async findPublicProfile(viewerId, targetId) {
      const [profile, block, match, viewerLocation] = await Promise.all([
        client.profile.findUnique({
          where: { studentId: targetId },
          select: {
            studentId: true,
            fullName: true,
            birthDate: true,
            gender: true,
            faculty: true,
            cohort: true,
            lop: true,
            bio: true,
            connectionGoal: true,
            visibility: true,
            cauHinhHienThi: true,
            student: { select: { accountStatus: true } },
            location: { select: { latitude: true, longitude: true } },
            profileInterests: {
              where: { isVisible: true, interest: { isActive: true } },
              select: { interest: { select: { name: true } } },
              orderBy: { interest: { name: 'asc' } },
            },
            anhHoSo: {
              where: { trangThaiDuyet: TrangThaiDuyet.DA_DUYET },
              orderBy: [{ laAnhDaiDien: 'desc' }, { thuTu: 'asc' }],
              select: { duongDan: true },
            },
          },
        }),
        client.block.findFirst({
          where: {
            OR: [
              { blockerId: viewerId, blockedId: targetId },
              { blockerId: targetId, blockedId: viewerId },
            ],
          },
          select: { blockerId: true },
        }),
        client.match.findFirst({
          where: {
            status: { not: MatchStatus.DA_HUY },
            OR: [
              { studentAId: viewerId, studentBId: targetId },
              { studentAId: targetId, studentBId: viewerId },
            ],
          },
          select: { id: true },
        }),
        client.profileLocation.findUnique({
          where: { studentId: viewerId },
          select: { latitude: true, longitude: true },
        }),
      ]);
      if (!profile || block) return null;

      const discoverable =
        profile.visibility === ProfileVisibility.CON_HOAT_DONG &&
        profile.student.accountStatus === AccountStatus.HOAT_DONG;
      if (!discoverable && !match) return null;

      return {
        studentId: profile.studentId,
        fullName: profile.fullName,
        birthDate: profile.birthDate,
        gender: profile.gender,
        faculty: profile.faculty,
        cohort: profile.cohort,
        lop: profile.lop,
        bio: profile.bio,
        connectionGoal: profile.connectionGoal,
        privacy: profile.cauHinhHienThi,
        interests: profile.profileInterests.map((item) => item.interest.name),
        photoPaths: profile.anhHoSo.map((photo) => photo.duongDan),
        location: profile.location,
        matched: match !== null,
        viewerLocation,
      };
    },
  };
}

export const profileRepository = createProfileRepository();

import { Prisma, type Interest } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { createDiscoveryRepository } from '../discovery/discovery.repository.js';
import { createDiscoveryService } from '../discovery/discovery.service.js';
import type { DiscoverySearchCriteria } from '../discovery/discovery.queries.js';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  UpdateProfileBody,
  UpdatePreferencesBody,
} from './profile.schemas.js';

const profileDetailsInclude = {
  profileInterests: {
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
    },
  },
} satisfies Prisma.ProfileInclude;

const updatedProfileInclude = {
  profileInterests: {
    include: {
      interest: { select: { id: true, name: true } },
    },
  },
  searchPreference: true,
} satisfies Prisma.ProfileInclude;

export type ProfileDetails = Prisma.ProfileGetPayload<{
  include: typeof profileDetailsInclude;
}> &
  EditorialProfile;

export type UpdatedProfile = Prisma.ProfileGetPayload<{
  include: typeof updatedProfileInclude;
}> &
  EditorialProfile;

export type ProfileUpdate = UpdateProfileBody;
export interface EditorialRevision {
  id: string;
  version: number;
  displayName: string;
  bio: string;
  avatarAssetId: string | null;
  avatarModerationHidden: boolean;
  status: string;
  reason: string | null;
}
export interface EditorialProfile {
  displayName: string;
  schoolDomain: string | null;
  phone: string | null;
  privacy: Record<string, boolean>;
  approvedRevision: EditorialRevision | null;
  pendingRevision: EditorialRevision | null;
}

async function loadEditorial(
  db: Prisma.TransactionClient,
  studentId: string
): Promise<EditorialProfile> {
  const [result] = await db.$queryRaw<EditorialProfile[]>`
    SELECT coalesce(ps.display_name,'Sinh viên') AS "displayName",ps.phone,
      student_private.school_domain(p.student_id) AS "schoolDomain",
      coalesce(ps.privacy,'{}'::jsonb) AS privacy,
      CASE WHEN approved.id IS NOT NULL THEN jsonb_build_object('id',approved.id,'version',approved.version,'displayName',approved.display_name,'bio',approved.bio,
        'avatarAssetId',approved.avatar_asset_id,'avatarModerationHidden',coalesce(approved_asset.moderation_hidden,false),
        'status',approved.status,'reason',approved.reason,'aiStatus',approved.ai_status,'reviewedByAi',approved.reviewed_by_ai) END AS "approvedRevision",
      (SELECT jsonb_build_object('id',rev.id,'version',rev.version,'displayName',rev.display_name,'bio',rev.bio,'avatarAssetId',rev.avatar_asset_id,
          'avatarModerationHidden',coalesce(asset.moderation_hidden,false),'status',rev.status,'reason',rev.reason,
          'aiStatus',rev.ai_status,'aiSummary',rev.ai_summary,'reviewedByAi',rev.reviewed_by_ai)
        FROM student_private.profile_revisions rev LEFT JOIN student_private.media_assets asset ON asset.id=rev.avatar_asset_id
        WHERE rev.student_id=p.student_id AND rev.status<>'APPROVED'
          AND rev.version>coalesce(approved.version,0) ORDER BY rev.version DESC LIMIT 1) AS "pendingRevision"
    FROM public.profiles p LEFT JOIN student_private.profile_settings ps ON ps.student_id=p.student_id
    LEFT JOIN student_private.profile_revisions approved ON approved.id=ps.approved_revision_id
    LEFT JOIN student_private.media_assets approved_asset ON approved_asset.id=approved.avatar_asset_id
    WHERE p.student_id=${studentId}::uuid
  `;
  return (
    result ?? {
      displayName: 'Sinh viên',
      schoolDomain: null,
      phone: null,
      privacy: {},
      approvedRevision: null,
      pendingRevision: null,
    }
  );
}

export interface ProfileRepository {
  findProfile(studentId: string): Promise<ProfileDetails | null>;
  hasProfile(studentId: string): Promise<boolean>;
  updateProfile(
    studentId: string,
    data: ProfileUpdate
  ): Promise<UpdatedProfile>;
  countActiveInterests(interestIds: readonly string[]): Promise<number>;
  replaceInterests(
    studentId: string,
    interestIds: readonly string[],
    hiddenInterestIds?: readonly string[]
  ): Promise<void>;
  upsertPreferences(
    studentId: string,
    preferences: UpdatePreferencesBody
  ): Promise<DiscoverySearchCriteria>;
  listActiveInterests(): Promise<Array<Pick<Interest, 'id' | 'name'>>>;
}

export function createProfileRepository(
  client: PrismaClient = prisma
): ProfileRepository {
  return {
    async findProfile(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        include: profileDetailsInclude,
      });
      return profile
        ? { ...profile, ...(await loadEditorial(client, studentId)) }
        : null;
    },

    async hasProfile(studentId) {
      const profile = await client.profile.findUnique({
        where: { studentId },
        select: { studentId: true },
      });
      return profile !== null;
    },

    async updateProfile(studentId, data) {
      return client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM public.students WHERE id=${studentId}::uuid FOR UPDATE`;
        await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id) VALUES(${studentId}::uuid) ON CONFLICT DO NOTHING`;
        const editorial = await loadEditorial(tx, studentId);
        if (data.phone !== undefined || data.privacy !== undefined) {
          await tx.$executeRaw`UPDATE student_private.profile_settings SET
            phone=${data.phone === undefined ? editorial.phone : data.phone},
            privacy=${JSON.stringify(data.privacy ?? editorial.privacy)}::jsonb WHERE student_id=${studentId}::uuid`;
        }
        const pending =
          editorial.pendingRevision?.status === 'PENDING' ? editorial.pendingRevision : null;
        // A partial edit may inherit a pending draft, never a rejected one.
        const previous = pending ?? editorial.approvedRevision;
        const nameChanged =
          data.displayName !== undefined && data.displayName !== previous?.displayName;
        const repeatsPending =
          pending &&
          !nameChanged &&
          (data.bio === undefined || data.bio === pending.bio) &&
          (data.avatarAssetId === undefined ||
            (data.avatarAssetId === pending.avatarAssetId && !pending.avatarModerationHidden));
        if (
          !repeatsPending &&
          (nameChanged || data.bio !== undefined || data.avatarAssetId !== undefined)
        ) {
          if (data.avatarAssetId) {
            const [asset] = await tx.$queryRaw<
              { id: string }[]
            >`SELECT id FROM student_private.media_assets
              WHERE id=${data.avatarAssetId}::uuid AND owner_id=${studentId}::uuid AND finalized_at IS NOT NULL AND NOT moderation_hidden`;
            if (!asset)
              throw new AppError(
                422,
                'Avatar must be a finalized image owned by this student and available for publication.'
              );
          }
          // Only changed content replaces a pending revision and invalidates its assignment.
          await tx.$executeRaw`UPDATE student_private.profile_revisions SET status='REJECTED',reason='Superseded by a newer submission.',reviewed_at=now()
            WHERE student_id=${studentId}::uuid AND status='PENDING'`;
          const inheritedAvatar = previous?.avatarModerationHidden ? null : (previous?.avatarAssetId ?? null);
          await tx.$executeRaw`INSERT INTO student_private.profile_revisions(student_id,display_name,bio,avatar_asset_id,version)
            SELECT ${studentId}::uuid,${data.displayName ?? previous?.displayName ?? editorial.displayName},${data.bio ?? previous?.bio ?? ''},
              ${data.avatarAssetId === undefined ? inheritedAvatar : data.avatarAssetId}::uuid,
              coalesce(max(version),0)+1 FROM student_private.profile_revisions WHERE student_id=${studentId}::uuid`;
        }
        const profile = await tx.profile.update({
          where: { studentId },
          data: {
            ...(data.gender !== undefined && { gender: data.gender }),
            ...(data.faculty !== undefined && { faculty: data.faculty || null }),
            ...(data.cohort !== undefined && { cohort: data.cohort || null }),
            ...(data.connectionGoal !== undefined && {
              connectionGoal: data.connectionGoal,
            }),
            ...(data.visibility !== undefined && {
              visibility: data.visibility,
            }),
          },
          include: updatedProfileInclude,
        });
        return { ...profile, ...(await loadEditorial(tx, studentId)) };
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

    async replaceInterests(studentId, interestIds, hiddenInterestIds = []) {
      await client.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT id FROM public.students WHERE id=${studentId}::uuid FOR UPDATE`;
        await transaction.profileInterest.deleteMany({
          where: { studentId },
        });

        if (interestIds.length > 0) {
          await transaction.profileInterest.createMany({
            data: interestIds.map((interestId) => ({
              studentId,
              interestId,
              isVisible: !hiddenInterestIds.includes(interestId),
            })),
          });
        }
      });
    },

    upsertPreferences(studentId, preferences) {
      return createDiscoveryService(
        createDiscoveryRepository(client)
      ).updateSearchCriteria(studentId, preferences);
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

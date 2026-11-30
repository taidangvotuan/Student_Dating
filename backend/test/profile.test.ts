import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  UpdateProfileSchema,
  UpdatePreferencesSchema,
  UpdateInterestsSchema,
  isAtLeastAge,
} from '../src/modules/profile/profile.schemas.js';
import {
  createProfileService,
} from '../src/modules/profile/profile.service.js';
import {
  createProfileRepository as createPrismaProfileRepository,
  type ProfileIdentityState,
  type ProfileRepository,
} from '../src/modules/profile/profile.repository.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { captureInfoLogs } from './helpers/capture-logger.js';

const identityState: ProfileIdentityState = {
  verificationStatus: 'CHUA_XAC_THUC',
  fullName: 'Nguyen Van A',
  birthDate: new Date('2004-05-10T00:00:00.000Z'),
  gender: 'Nam',
  faculty: 'Khoa học Máy tính',
  cohort: 'K19',
  lop: 'KHMT2024',
};

const minimumAgeConfig = { getMinimumAge: async () => 18 };

function createProfileRepository(
  overrides: Partial<ProfileRepository> = {}
): ProfileRepository {
  return {
    findProfile: async () => null,
    hasProfile: async () => false,
    findIdentityState: async () => null,
    updateProfile: async () => {
      throw new Error('Unexpected profile update.');
    },
    countActiveInterests: async () => 0,
    replaceInterests: async () => {},
    listActiveInterests: async () => [],
    upsertLocation: async () => {},
    deleteLocation: async () => {},
    updatePrivacy: async () => {},
    findPrivacy: async () => undefined,
    findPublicProfile: async () => null,
    ...overrides,
  };
}

// M4: chính sách nội dung và kho ảnh được stub; có test riêng trong content-policy.test.ts.
const allowAllContent = { assertAllowed: async () => {} };
const signNothing = { createSignedReadUrls: async () => new Map<string, string>() };

function createTestProfileService(
  repository: ProfileRepository,
  config: { getMinimumAge: () => Promise<number> } = minimumAgeConfig,
  contentPolicy: { assertAllowed: (fields: readonly { field: string; text: string | null | undefined }[]) => Promise<void> } = allowAllContent
) {
  return createProfileService(repository, config, { contentPolicy, storage: signNothing });
}

describe('Profile Module', () => {
  describe('UpdateProfileSchema Validation', () => {
    it('should reject an empty update object', () => {
      const result = UpdateProfileSchema.safeParse({});
      assert.equal(result.success, false);
      if (!result.success) {
        assert.ok(
          result.error.issues.some((issue) =>
            issue.message.includes('At least one profile field must be provided')
          )
        );
      }
    });

    it('should accept valid partial update fields', () => {
      const result = UpdateProfileSchema.safeParse({
        fullName: 'Nguyen Van A',
        visibility: 'CON_HOAT_DONG',
        birthDate: '2001-08-20',
      });
      assert.equal(result.success, true);
    });

    it('should reject invalid visibility values', () => {
      const result = UpdateProfileSchema.safeParse({
        visibility: 'UNAUTHORIZED_STATUS',
      });
      assert.equal(result.success, false);
    });

    it('should reject invalid birthDate format', () => {
      const result = UpdateProfileSchema.safeParse({
        birthDate: '20-08-2001',
      });
      assert.equal(result.success, false);
    });

    it('accepts class name and Vietnamese mobile numbers, and allows clearing the phone (M15)', () => {
      assert.equal(UpdateProfileSchema.safeParse({ lop: 'KHMT2024', soDienThoai: '0912345678' }).success, true);
      assert.equal(UpdateProfileSchema.safeParse({ soDienThoai: '+84912345678' }).success, true);
      assert.equal(UpdateProfileSchema.safeParse({ soDienThoai: null }).success, true);
      assert.equal(UpdateProfileSchema.safeParse({ soDienThoai: '0212345678' }).success, false);
      assert.equal(UpdateProfileSchema.safeParse({ lop: '   ' }).success, false);
    });
  });

  describe('isAtLeastAge (C8, SEQ-12)', () => {
    const today = new Date('2026-12-01T10:00:00.000Z');

    it('accepts a birthday exactly on the cutoff and rejects one day later', () => {
      assert.equal(isAtLeastAge('2008-12-01', 18, today), true);
      assert.equal(isAtLeastAge('2008-12-02', 18, today), false);
    });

    it('clamps 29 February the same way as PostgreSQL date arithmetic', () => {
      const leapDay = new Date('2028-02-29T00:00:00.000Z');
      // PostgreSQL: '2028-02-29' - 18 years = '2010-02-28'.
      assert.equal(isAtLeastAge('2010-02-28', 18, leapDay), true);
      assert.equal(isAtLeastAge('2010-03-01', 18, leapDay), false);
    });

    it('rejects unparseable dates', () => {
      assert.equal(isAtLeastAge('not-a-date', 18, today), false);
    });
  });

  describe('UpdatePreferencesSchema Validation', () => {
    it('should accept valid age range and filters', () => {
      const result = UpdatePreferencesSchema.safeParse({
        minAge: 18,
        maxAge: 25,
        preferredGender: 'Nu',
        maxDistanceKm: 20,
        verifiedOnly: true,
      });
      assert.equal(result.success, true);
    });

    it('should reject when minAge is greater than maxAge', () => {
      const result = UpdatePreferencesSchema.safeParse({
        minAge: 30,
        maxAge: 20,
      });
      assert.equal(result.success, false);
      if (!result.success) {
        assert.ok(
          result.error.issues.some((issue) =>
            issue.message.includes('minAge cannot be greater than maxAge')
          )
        );
      }
    });

    it('should reject minAge below 18', () => {
      const result = UpdatePreferencesSchema.safeParse({
        minAge: 16,
      });
      assert.equal(result.success, false);
    });
  });

  describe('UpdateInterestsSchema Validation', () => {
    it('should accept valid array of UUIDs', () => {
      const result = UpdateInterestsSchema.safeParse({
        interestIds: [
          'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
        ],
      });
      assert.equal(result.success, true);
    });

    it('should reject non-UUID strings', () => {
      const result = UpdateInterestsSchema.safeParse({
        interestIds: ['invalid-uuid-string'],
      });
      assert.equal(result.success, false);
    });
  });

  describe('ProfileService', () => {
    it('logs profile updates with changed field names, not profile contents', async () => {
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => ({ studentId: 'student-id' } as never),
        }),
        minimumAgeConfig
      );

      const logs = await captureInfoLogs(async () => {
        await service.updateProfile('student-id', { fullName: 'Private name' });
      });

      assert.deepEqual(logs, [{
        message: '[Profile Service] Update profile success',
        metadata: {
          action: 'profile.updated',
          studentId: 'student-id',
          updatedFields: ['fullName'],
          bioQueuedForReview: false,
        },
      }]);
      assert.equal(JSON.stringify(logs).includes('Private name'), false);
    });

    it('should throw 404 AppError when getProfile is called for non-existent student', async () => {
      const service = createTestProfileService(createProfileRepository());

      await assert.rejects(
        () => service.getProfile('00000000-0000-0000-0000-000000000000'),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 404);
          assert.equal(err.message, 'Profile not found.');
          return true;
        }
      );
    });

    it('should throw 404 AppError when updateProfile is called for non-existent student', async () => {
      const service = createTestProfileService(createProfileRepository());

      await assert.rejects(
        () =>
          service.updateProfile('00000000-0000-0000-0000-000000000000', {
            fullName: 'Test User',
          }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 404);
          assert.equal(err.message, 'Profile not found.');
          return true;
        }
      );
    });

    it('rejects changed identity fields once the student card is verified (C5, SEQ-16)', async () => {
      let updated = false;
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => ({ ...identityState, verificationStatus: 'DA_XAC_THUC' }),
          updateProfile: async () => {
            updated = true;
            return { studentId: 'student-id' } as never;
          },
        }),
        minimumAgeConfig
      );

      for (const body of [
        { fullName: 'Tên mới' },
        { birthDate: '2004-05-11' },
        { gender: 'Nữ' },
        { faculty: 'Hệ thống Thông tin' },
        { cohort: 'K20' },
        { lop: 'HTTT2024' },
      ]) {
        await assert.rejects(
          () => service.updateProfile('student-id', body),
          (error: unknown) =>
            error instanceof AppError && error.statusCode === 409 && error.code === 'IDENTITY_LOCKED'
        );
      }
      assert.equal(updated, false);
    });

    it('allows a verified student to resend unchanged identity values with other edits', async () => {
      let updateData: unknown;
      let bioSubmission: unknown;
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => ({ ...identityState, verificationStatus: 'DA_XAC_THUC' }),
          updateProfile: async (_studentId, data, bio) => {
            updateData = data;
            bioSubmission = bio;
            return { studentId: 'student-id' } as never;
          },
        }),
        minimumAgeConfig
      );

      await service.updateProfile('student-id', {
        fullName: identityState.fullName,
        birthDate: '2004-05-10',
        bio: 'Thích đọc sách',
      });
      assert.deepEqual(updateData, {
        fullName: identityState.fullName,
        birthDate: new Date('2004-05-10'),
      });
      // M5: giới thiệu mới vào hàng đợi kiểm duyệt thay vì ghi thẳng vào hồ sơ.
      assert.equal(bioSubmission, 'Thích đọc sách');
    });

    it('lets an unverified student correct identity fields', async () => {
      let updated = false;
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => {
            updated = true;
            return { studentId: 'student-id' } as never;
          },
        }),
        minimumAgeConfig
      );

      await service.updateProfile('student-id', { fullName: 'Nguyễn Văn B', lop: 'KHMT2025' });
      assert.equal(updated, true);
    });

    it('rejects a new birth date below the configured minimum age (C8)', async () => {
      let updated = false;
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => {
            updated = true;
            return { studentId: 'student-id' } as never;
          },
        }),
        { getMinimumAge: async () => 21 }
      );
      const twentyYearsAgo = new Date();
      twentyYearsAgo.setUTCFullYear(twentyYearsAgo.getUTCFullYear() - 20);

      await assert.rejects(
        () => service.updateProfile('student-id', {
          birthDate: twentyYearsAgo.toISOString().slice(0, 10),
        }),
        (error: unknown) =>
          error instanceof AppError && error.statusCode === 422 && error.code === 'UNDERAGE'
      );
      assert.equal(updated, false);
    });

    it('maps a moderation-controlled visibility to 409 PROFILE_VISIBILITY_LOCKED (State-HoSoHenHo)', async () => {
      const service = createTestProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => null,
        }),
        minimumAgeConfig
      );

      await assert.rejects(
        () => service.updateProfile('student-id', { visibility: 'CON_HOAT_DONG' }),
        (error: unknown) =>
          error instanceof AppError &&
          error.statusCode === 409 &&
          error.code === 'PROFILE_VISIBILITY_LOCKED'
      );
    });

    it('should reject inactive interest IDs before replacing selected interests', async () => {
      let replaced = false;
      const service = createTestProfileService(
        createProfileRepository({
          hasProfile: async () => true,
          countActiveInterests: async () => 0,
          replaceInterests: async () => {
            replaced = true;
          },
        })
      );

      await assert.rejects(
        () =>
          service.setInterests('00000000-0000-0000-0000-000000000000', {
            interestIds: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
          }),
        (err: unknown) => err instanceof AppError && err.statusCode === 422
      );
      assert.equal(replaced, false);
    });
  });

  describe('ProfileRepository visibility guard (C5, State-HoSoHenHo)', () => {
    function createClient(updatedCount: number) {
      const calls: Array<{ operation: string; args: unknown }> = [];
      const transaction = {
        profile: {
          updateMany: async (args: unknown) => {
            calls.push({ operation: 'updateMany', args });
            return { count: updatedCount };
          },
          findUnique: async (args: unknown) => {
            calls.push({ operation: 'findUnique', args });
            return { studentId: 'student-id' };
          },
        },
      };
      const client = {
        $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) =>
          operation(transaction),
      } as unknown as PrismaClient;
      return { client, calls };
    }

    it('only changes visibility when the current state is user-controlled', async () => {
      const { client, calls } = createClient(1);
      const repository = createPrismaProfileRepository(client);

      await repository.updateProfile('student-id', { visibility: 'CON_HOAT_DONG' });
      assert.deepEqual(calls[0], {
        operation: 'updateMany',
        args: {
          where: { studentId: 'student-id', visibility: { in: ['CON_HOAT_DONG', 'BI_AN'] } },
          data: { visibility: 'CON_HOAT_DONG' },
        },
      });
    });

    it('returns null without reading the profile when a locked profile tries to reopen itself', async () => {
      const { client, calls } = createClient(0);
      const repository = createPrismaProfileRepository(client);

      assert.equal(await repository.updateProfile('student-id', { visibility: 'BI_AN' }), null);
      assert.deepEqual(calls.map((call) => call.operation), ['updateMany']);
    });

    it('does not add a visibility condition for other field updates', async () => {
      const { client, calls } = createClient(1);
      const repository = createPrismaProfileRepository(client);

      await repository.updateProfile('student-id', { connectionGoal: 'Bạn bè' });
      assert.deepEqual(calls[0].args, {
        where: { studentId: 'student-id' },
        data: { connectionGoal: 'Bạn bè' },
      });
    });
  });
});

describe('Profile location, privacy and public view (M14, M15, Constraint-06)', () => {
  it('rounds coordinates to two decimals (~1 km) before saving', async () => {
    let saved: unknown;
    const service = createTestProfileService(
      createProfileRepository({
        hasProfile: async () => true,
        upsertLocation: async (_id, latitude, longitude) => {
          saved = { latitude, longitude };
        },
      })
    );

    assert.deepEqual(await service.setLocation('student-id', { latitude: 10.87039, longitude: 106.80325 }), {
      latitude: 10.87,
      longitude: 106.8,
    });
    assert.deepEqual(saved, { latitude: 10.87, longitude: 106.8 });
  });

  it('merges privacy flags with stored settings and treats unknown stored keys as hidden', async () => {
    let saved: unknown;
    const service = createTestProfileService(
      createProfileRepository({
        findPrivacy: async () => ({ tuoi: true, lop: 'yes' }),
        updatePrivacy: async (_id, settings) => {
          saved = settings;
        },
      })
    );

    const result = await service.updatePrivacy('student-id', { gioiThieu: true });
    assert.equal(result.tuoi, true);
    assert.equal(result.gioiThieu, true);
    assert.equal(result.lop, false);
    assert.equal(result.khoa, false);
    assert.deepEqual(saved, result);
  });

  it('returns 404 for privacy updates without a profile', async () => {
    const service = createTestProfileService(createProfileRepository());
    await assert.rejects(
      service.updatePrivacy('student-id', { tuoi: false }),
      (error: unknown) => error instanceof AppError && error.code === 'PROFILE_NOT_FOUND'
    );
  });

  it('projects another student profile through the owner privacy settings', async () => {
    const service = createTestProfileService(
      createProfileRepository({
        findPublicProfile: async () => ({
          studentId: 'target-id',
          fullName: 'Trần Thị B',
          birthDate: new Date('2004-01-01T00:00:00.000Z'),
          gender: 'Nữ',
          faculty: 'Hệ thống Thông tin',
          cohort: 'K19',
          lop: 'HTTT2024',
          bio: 'Thích chạy bộ',
          connectionGoal: 'Hẹn hò',
          privacy: { tuoi: false, gioiTinh: true, khoa: true, khoaHoc: false, lop: false, gioiThieu: true, mucTieuKetNoi: false, soThich: true, khoangCach: true },
          interests: ['Chạy bộ'],
          photoPaths: [],
          location: { latitude: 10.87, longitude: 106.8 },
          viewerLocation: { latitude: 10.88, longitude: 106.8 },
          matched: false,
        }),
      })
    );

    const profile = await service.getPublicProfile('viewer-id', 'target-id');
    assert.deepEqual(profile, {
      studentId: 'target-id',
      fullName: 'Trần Thị B',
      avatarUrl: null,
      gender: 'Nữ',
      faculty: 'Hệ thống Thông tin',
      bio: 'Thích chạy bộ',
      interests: ['Chạy bộ'],
      distanceKm: 1.1,
      photos: [],
      matched: false,
    });
  });

  it('hides blocked or invisible profiles as not found', async () => {
    const service = createTestProfileService(createProfileRepository({ findPublicProfile: async () => null }));
    await assert.rejects(
      service.getPublicProfile('viewer-id', 'target-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
  });

  it('clears the bio immediately with an empty string and rejects blocked content (M4, M5)', async () => {
    let bioSubmission: unknown = 'not-called';
    const service = createTestProfileService(
      createProfileRepository({
        findIdentityState: async () => identityState,
        updateProfile: async (_id, _data, bio) => {
          bioSubmission = bio;
          return { studentId: 'student-id' } as never;
        },
      })
    );
    await service.updateProfile('student-id', { bio: '' });
    assert.equal(bioSubmission, null);

    const blocked = createTestProfileService(
      createProfileRepository({ findIdentityState: async () => identityState }),
      minimumAgeConfig,
      {
        assertAllowed: async () => {
          throw new AppError(422, 'Blocked.', 'CONTENT_BLOCKED');
        },
      }
    );
    await assert.rejects(
      blocked.updateProfile('student-id', { connectionGoal: 'Kiếm tiền nhanh' }),
      (error: unknown) => error instanceof AppError && error.code === 'CONTENT_BLOCKED'
    );
  });
});

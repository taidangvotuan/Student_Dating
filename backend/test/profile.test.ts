import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  UpdateProfileSchema,
  UpdatePreferencesSchema,
  UpdateInterestsSchema,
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
  gender: 'Nam',
  faculty: 'Khoa học Máy tính',
  cohort: 'K19',
  lop: 'KHMT2024',
};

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
    upsertPreferences: async () => {
      throw new Error('Unexpected preference upsert.');
    },
    listActiveInterests: async () => [],
    ...overrides,
  };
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
        gender: 'Nam',
        bio: 'Xin chào',
      });
      assert.equal(result.success, true);
    });

    it('ignores read-only identity fields and rejects a request with no editable fields', () => {
      const withEditableField = UpdateProfileSchema.safeParse({
        fullName: 'Tên mới',
        birthDate: 'not-a-date',
        bio: 'Xin chào',
      });
      assert.equal(withEditableField.success, true);
      if (withEditableField.success) {
        assert.deepEqual(withEditableField.data, { bio: 'Xin chào' });
      }

      const readOnlyFieldsOnly = UpdateProfileSchema.safeParse({
        fullName: 'Tên mới',
        birthDate: '2001-08-20',
      });
      assert.equal(readOnlyFieldsOnly.success, false);
    });

    it('should reject invalid visibility values', () => {
      const result = UpdateProfileSchema.safeParse({
        visibility: 'UNAUTHORIZED_STATUS',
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
      const service = createProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => ({ studentId: 'student-id' } as never),
        })
      );

      const logs = await captureInfoLogs(async () => {
        await service.updateProfile('student-id', { bio: 'Private profile text' });
      });

      assert.deepEqual(logs, [{
        message: '[Profile Service] Update profile success',
        metadata: {
          action: 'profile.updated',
          studentId: 'student-id',
          updatedFields: ['bio'],
        },
      }]);
      assert.equal(JSON.stringify(logs).includes('Private profile text'), false);
    });

    it('continues returning read-only identity values from the profile read operation', async () => {
      const profile = {
        fullName: 'Nguyen Van A',
        birthDate: new Date('2004-05-10T00:00:00.000Z'),
      };
      const service = createProfileService(
        createProfileRepository({
          findProfile: async () => profile as never,
        })
      );

      assert.deepEqual(await service.getProfile('student-id'), profile);
    });

    it('should throw 404 AppError when getProfile is called for non-existent student', async () => {
      const service = createProfileService(createProfileRepository());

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
      const service = createProfileService(createProfileRepository());

      await assert.rejects(
        () =>
          service.updateProfile('00000000-0000-0000-0000-000000000000', {
            bio: 'Test profile',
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
      const service = createProfileService(
        createProfileRepository({
          findIdentityState: async () => ({ ...identityState, verificationStatus: 'DA_XAC_THUC' }),
          updateProfile: async () => {
            updated = true;
            return { studentId: 'student-id' } as never;
          },
        })
      );

      for (const body of [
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
      const service = createProfileService(
        createProfileRepository({
          findIdentityState: async () => ({ ...identityState, verificationStatus: 'DA_XAC_THUC' }),
          updateProfile: async (_studentId, data) => {
            updateData = data;
            return { studentId: 'student-id' } as never;
          },
        })
      );

      await service.updateProfile('student-id', {
        gender: 'Nam',
        bio: 'Thích đọc sách',
      });
      assert.deepEqual(updateData, {
        gender: identityState.gender,
        bio: 'Thích đọc sách',
      });
    });

    it('lets an unverified student correct identity fields', async () => {
      let updated = false;
      const service = createProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => {
            updated = true;
            return { studentId: 'student-id' } as never;
          },
        })
      );

      await service.updateProfile('student-id', { faculty: 'Hệ thống Thông tin', lop: 'KHMT2025' });
      assert.equal(updated, true);
    });

    it('maps a moderation-controlled visibility to 409 PROFILE_VISIBILITY_LOCKED (State-HoSoHenHo)', async () => {
      const service = createProfileService(
        createProfileRepository({
          findIdentityState: async () => identityState,
          updateProfile: async () => null,
        })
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
      const service = createProfileService(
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

      await repository.updateProfile('student-id', { bio: 'Xin chào' });
      assert.deepEqual(calls[0].args, {
        where: { studentId: 'student-id' },
        data: { bio: 'Xin chào' },
      });
    });
  });
});

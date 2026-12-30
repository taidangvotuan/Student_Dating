import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  UpdateProfileSchema,
  UpdatePreferencesSchema,
  UpdateInterestsSchema,
} from '../src/modules/profile/profile.schemas.js';
import { createProfileService } from '../src/modules/profile/profile.service.js';
import type { EditorialProfile, ProfileRepository } from '../src/modules/profile/profile.repository.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { captureInfoLogs } from './helpers/capture-logger.js';
import { createProfileRepository as createDatabaseProfileRepository } from '../src/modules/profile/profile.repository.js';
import type { PrismaClient } from '@prisma/client';

function createProfileRepository(
  overrides: Partial<ProfileRepository> = {}
): ProfileRepository {
  return {
    findProfile: async () => null,
    hasProfile: async () => false,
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
            issue.message.includes(
              'At least one profile field must be provided'
            )
          )
        );
      }
    });

    it('should accept valid partial update fields', () => {
      const result = UpdateProfileSchema.safeParse({
        displayName: 'Nguyen Van A',
        visibility: 'CON_HOAT_DONG',
      });
      assert.equal(result.success, true);
    });

    it('should reject invalid visibility values', () => {
      const result = UpdateProfileSchema.safeParse({
        visibility: 'UNAUTHORIZED_STATUS',
      });
      assert.equal(result.success, false);
    });

    it('does not allow changes to the date of birth', () => {
      const result = UpdateProfileSchema.safeParse({
        birthDate: '2001-08-20',
        fullName: 'Valid name',
      });
      assert.equal(result.success, false);
    });

    it('accepts self-declared faculty and cohort', () => {
      assert.equal(
        UpdateProfileSchema.safeParse({ faculty: 'Khoa học Máy tính', cohort: '2023' }).success,
        true
      );
    });

    it('rejects all trusted identity and moderation fields', () => {
      for (const field of [
        'fullName',
        'birthDate',
        'studentNumber',
        'approvedRevisionId',
        'moderationHidden',
      ]) {
        assert.equal(
          UpdateProfileSchema.safeParse({ [field]: 'override' }).success,
          false
        );
      }
    });
  });

  describe('UpdatePreferencesSchema Validation', () => {
    it('rejects a distance limit and disabling verified profiles', () => {
      for (const maxDistanceKm of [null, 20]) {
        assert.equal(
          UpdatePreferencesSchema.safeParse({ minAge: 18, maxDistanceKm })
            .success,
          false
        );
      }
      assert.equal(
        UpdatePreferencesSchema.safeParse({ verifiedOnly: false }).success,
        false
      );
    });

    it('should accept valid age range and filters', () => {
      const result = UpdatePreferencesSchema.safeParse({
        minAge: 18,
        maxAge: 25,
        preferredGender: 'Nu',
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
    it('allows privacy only for selected interests', () => {
      const id = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      assert.equal(
        UpdateInterestsSchema.safeParse({
          interestIds: [id],
          hiddenInterestIds: [id],
        }).success,
        true
      );
      assert.equal(
        UpdateInterestsSchema.safeParse({
          interestIds: [],
          hiddenInterestIds: [id],
        }).success,
        false
      );
    });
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
    it('submits a pending revision without replacing approved content or an identical pending submission', async () => {
      const profileUpdates: unknown[] = [];
      const statements: string[] = [];
      const editorial: EditorialProfile = {
        displayName: 'Nickname',
        phone: null,
        privacy: {},
        approvedRevision: {
          id: 'approved',
          displayName: 'Nickname',
          bio: 'Approved public bio',
          avatarAssetId: null,
          avatarModerationHidden: false,
          version: 1,
          status: 'APPROVED',
          reason: null,
        },
        pendingRevision: null,
      };
      const db = {
        async $queryRaw(strings: TemplateStringsArray) {
          return strings.join('').includes('SELECT id FROM public.students')
            ? []
            : [editorial];
        },
        async $executeRaw(strings: TemplateStringsArray) {
          statements.push(strings.join(''));
          return 1;
        },
        profile: {
          async update(input: { data: unknown }) {
            profileUpdates.push(input.data);
            return { studentId: 'student-id', bio: 'Approved public bio' };
          },
        },
        async $transaction<T>(fn: (tx: unknown) => Promise<T>) {
          return fn(db);
        },
      };
      const repo = createDatabaseProfileRepository(
        db as unknown as PrismaClient
      );
      const result = await repo.updateProfile('student-id', {
        bio: 'Pending revised bio',
      });
      assert.equal(result.bio, 'Approved public bio');
      assert.deepEqual(profileUpdates, [{}]);
      assert.ok(
        statements.some((sql) =>
          sql.includes('INSERT INTO student_private.profile_revisions')
        )
      );
      assert.ok(
        statements.some(
          (sql) =>
            sql.includes("status='REJECTED'") &&
            sql.includes("status='PENDING'")
        )
      );
      assert.equal(
        statements.some((sql) => sql.includes('approved_revision_id=')),
        false
      );

      editorial.pendingRevision = {
        id: 'pending',
        displayName: 'Nickname',
        bio: 'Pending revised bio',
        avatarAssetId: null,
        avatarModerationHidden: false,
        version: 2,
        status: 'PENDING',
        reason: null,
      };
      statements.length = 0;
      const retried = await repo.updateProfile('student-id', {
        bio: 'Pending revised bio',
        avatarAssetId: null,
      });
      assert.equal(retried.pendingRevision?.id, 'pending');
      assert.ok(!statements.some((sql) => sql.includes('profile_revisions')));
    });
    it('reviews name-only edits and keeps private and rejected edits out of the public name', async () => {
      const submitted = { id: 'r1', displayName: 'Approved', bio: 'Public bio', version: 1,
        avatarAssetId: null, avatarModerationHidden: false, status: 'APPROVED', reason: null };
      const editorial: EditorialProfile = {
        displayName: submitted.displayName, phone: null, privacy: {},
        approvedRevision: submitted, pendingRevision: null,
      };
      const writes: { sql: string; values: unknown[] }[] = [];
      const db = {
        async $queryRaw() { return [editorial]; },
        async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
          writes.push({ sql: strings.join('?'), values });
          return 1;
        },
        profile: { async update() { return { studentId: 'student-id' }; } },
        async $transaction<T>(run: (tx: unknown) => Promise<T>) { return run(db); },
      };
      const repo = createDatabaseProfileRepository(db as unknown as PrismaClient);
      const revision = () => writes.find(({ sql }) => sql.includes('INSERT INTO student_private.profile_revisions'));
      const result = await repo.updateProfile('student-id', { displayName: 'Draft', phone: null });
      assert.equal(result.displayName, 'Approved');
      assert.ok(revision()?.values.includes('Draft'));
      assert.ok(revision()?.values.includes('Public bio'));
      assert.ok(!writes.some(({sql}) => /UPDATE student_private.profile_settings SET[^;]*display_name/.test(sql)));
      editorial.pendingRevision = { ...submitted, id: 'r2', displayName: 'Draft', version: 2, status: 'PENDING' };
      writes.length = 0;
      await repo.updateProfile('student-id', { displayName: 'Draft', phone: null });
      assert.ok(!writes.some(({ sql }) => sql.includes('profile_revisions')));
      await repo.updateProfile('student-id', { bio: 'New bio' });
      assert.ok(revision()?.values.includes('Draft'));
      writes.length = 0;
      editorial.pendingRevision.status = 'REJECTED';
      await repo.updateProfile('student-id', { bio: 'New bio' });
      assert.ok(revision()?.values.includes('Approved'));
      assert.ok(!revision()?.values.includes('Draft'));
    });
    it('logs profile updates with changed field names, not profile contents', async () => {
      const service = createProfileService(
        createProfileRepository({
          hasProfile: async () => true,
          updateProfile: async () => ({ studentId: 'student-id' }) as never,
        })
      );

      const logs = await captureInfoLogs(async () => {
        await service.updateProfile('student-id', {
          displayName: 'Private name',
        });
      });

      assert.deepEqual(logs, [
        {
          message: '[Profile Service] Update profile success',
          metadata: {
            action: 'profile.updated',
            studentId: 'student-id',
            updatedFields: ['displayName'],
          },
        },
      ]);
      assert.equal(JSON.stringify(logs).includes('Private name'), false);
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
            displayName: 'Test User',
          }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 404);
          assert.equal(err.message, 'Profile not found.');
          return true;
        }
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
});

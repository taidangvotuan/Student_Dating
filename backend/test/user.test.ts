import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, VerificationStatus, type PrismaClient } from '@prisma/client';
import { AppError } from '../src/shared/errors/AppError.js';
import { createUserRepository } from '../src/modules/user/user.repository.js';
import { EventBus } from '../src/shared/events/event-bus.js';
import type { UserEvents } from '../src/shared/events/user.events.js';
import {
  createUserService,
} from '../src/modules/user/user.service.js';
import {
  AssignRoleSchema,
  RejectVerificationSchema,
  SubmitVerificationSchema,
  UserIdParamsSchema,
} from '../src/modules/user/user.schemas.js';
import type {
  UserRepository,
} from '../src/modules/user/user.repository.js';
import { captureInfoLogs } from './helpers/capture-logger.js';

function createRepository(overrides: Partial<UserRepository> = {}) {
  const calls: string[] = [];
  const verification = {
    studentId: 'student-id',
    studentNumber: 'SV001',
    universityName: 'Test University',
    cardStoragePath: 'https://cdn.example.com/card.jpg',
    status: VerificationStatus.CHO_DUYET,
    reviewerId: null,
    rejectionReason: null,
    submittedAt: new Date('2026-01-01T00:00:00.000Z'),
    reviewedAt: null,
  };
  const repository: UserRepository = {
    async changeRole(actorId, userId, role, reason) {
      calls.push(`change-role:${actorId}:${userId}:${role}:${reason}`);
      return {
        kind: 'changed',
        previousRole: UserRole.USER,
        assignment: { userId, role, updatedAt: new Date('2026-01-01T00:00:00.000Z') },
      };
    },
    async getVerificationStatus(userId) {
      calls.push(`verification-status:${userId}`);
      return VerificationStatus.CHO_DUYET;
    },
    async getVerification(userId) {
      calls.push(`verification:${userId}`);
      return { ...verification, studentId: userId };
    },
    async listPendingVerifications() {
      calls.push('verification-pending');
      return [verification];
    },
    async submitVerification(userId, cardStoragePath) {
      calls.push(`submit:${userId}:${cardStoragePath}`);
      return {
        ...verification,
        studentId: userId,
        cardStoragePath,
        status: VerificationStatus.CHO_DUYET,
      };
    },
    async reviewVerification(userId, reviewerId, status, rejectionReason) {
      calls.push(`review:${userId}:${reviewerId}:${status}:${rejectionReason ?? ''}`);
      return {
        studentId: userId,
        status,
        reviewerId,
        rejectionReason: rejectionReason ?? null,
        reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
      };
    },
    ...overrides,
  };
  return { repository, calls };
}

const cardPath = 'student-id/the-sinh-vien/card.jpg';

function storageStub(exists = true) {
  return {
    objectExists: async () => exists,
    createSignedReadUrls: async (_bucket: string, paths: readonly string[]) =>
      new Map(paths.map((path) => [path, `https://signed.example/${path}`])),
  };
}

describe('User service', () => {
  it('submits a private student-card path and returns a short-lived URL (M17, SEQ-13)', async () => {
    const { repository, calls } = createRepository({
      async getVerification() {
        return {
          studentId: 'student-id',
          studentNumber: 'SV001',
          universityName: 'Test University',
          cardStoragePath: null,
          status: VerificationStatus.CHUA_XAC_THUC,
          reviewerId: null,
          rejectionReason: null,
          submittedAt: null,
          reviewedAt: null,
        };
      },
    });
    const publishedEvents: UserEvents[keyof UserEvents][] = [];
    const eventBus = new EventBus<UserEvents>();
    eventBus.subscribe('user.verification-submitted', (event) => publishedEvents.push(event));
    const service = createUserService(repository, eventBus, undefined, storageStub());

    const result = await service.submitVerification('student-id', cardPath);

    assert.equal(result.cardPath, cardPath);
    assert.equal(result.cardUrl, `https://signed.example/${cardPath}`);
    assert.deepEqual(publishedEvents, [{ userId: 'student-id' }]);
    assert.deepEqual(calls, [`submit:student-id:${cardPath}`]);
  });

  it('rejects card paths outside the student folder or missing from storage (M17)', async () => {
    const { repository, calls } = createRepository({
      async getVerification() {
        return {
          studentId: 'student-id',
          studentNumber: 'SV001',
          universityName: 'UIT',
          cardStoragePath: null,
          status: VerificationStatus.CHUA_XAC_THUC,
          reviewerId: null,
          rejectionReason: null,
          submittedAt: null,
          reviewedAt: null,
        };
      },
    });

    await assert.rejects(
      createUserService(repository, undefined, undefined, storageStub())
        .submitVerification('student-id', 'other-student/the-sinh-vien/card.jpg'),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_PATH_NOT_OWNED'
    );
    await assert.rejects(
      createUserService(repository, undefined, undefined, storageStub())
        .submitVerification('student-id', 'https://cdn.example.com/card.jpg'),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_PATH_NOT_OWNED'
    );
    await assert.rejects(
      createUserService(repository, undefined, undefined, storageStub(false))
        .submitVerification('student-id', cardPath),
      (error: unknown) => error instanceof AppError && error.code === 'FILE_NOT_FOUND'
    );
    assert.deepEqual(calls, []);
  });

  it('returns legacy HTTPS card URLs unchanged', async () => {
    const { repository } = createRepository();
    const service = createUserService(repository, undefined, undefined, storageStub());

    const verification = await service.getVerification('student-id');
    assert.equal(verification.cardUrl, 'https://cdn.example.com/card.jpg');
  });

  it('does not allow a verified student to resubmit', async () => {
    const { repository, calls } = createRepository({
      async getVerification() {
        return {
          studentId: 'student-id',
          studentNumber: 'SV001',
          universityName: 'Test University',
          cardStoragePath: 'https://cdn.example.com/card.jpg',
          status: VerificationStatus.DA_XAC_THUC,
          reviewerId: 'moderator-id',
          rejectionReason: null,
          submittedAt: new Date(),
          reviewedAt: new Date(),
        };
      },
    });
    const service = createUserService(repository, undefined, undefined, storageStub());

    await assert.rejects(
      service.submitVerification('student-id', cardPath),
      (error: unknown) => error instanceof AppError && error.statusCode === 409
    );
    assert.deepEqual(calls, []);
  });

  function invalidationSpy() {
    const invalidated: string[] = [];
    return {
      invalidated,
      accountAccess: {
        async invalidate(userId: string) {
          invalidated.push(userId);
        },
      },
    };
  }

  it('logs role assignment with the User service source, previous and new role', async () => {
    const { repository } = createRepository();
    const { accountAccess } = invalidationSpy();
    const service = createUserService(repository, undefined, accountAccess);

    const logs = await captureInfoLogs(async () => {
      await service.assignRole('admin-id', 'target-id', UserRole.MODERATOR, 'Bổ sung kiểm duyệt viên');
    });

    assert.deepEqual(logs, [{
      message: '[User Service] Assign role success',
      metadata: {
        action: 'user.role.assigned',
        actorId: 'admin-id',
        userId: 'target-id',
        previousRole: UserRole.USER,
        role: UserRole.MODERATOR,
      },
    }]);
    assert.equal(JSON.stringify(logs).includes('Bổ sung'), false);
  });

  it('changes the role with a reason and invalidates the cached access (C4, m7)', async () => {
    const { repository, calls } = createRepository();
    const { accountAccess, invalidated } = invalidationSpy();
    const service = createUserService(repository, undefined, accountAccess);

    const assignment = await service.assignRole(
      'admin-id',
      'target-id',
      UserRole.MODERATOR,
      'Bổ sung kiểm duyệt viên'
    );

    assert.equal(assignment.role, UserRole.MODERATOR);
    assert.deepEqual(calls, [
      'change-role:admin-id:target-id:MODERATOR:Bổ sung kiểm duyệt viên',
    ]);
    assert.deepEqual(invalidated, ['target-id']);
  });

  it('allows demoting a MODERATOR or ADMIN back to USER (C4, SEQ-28)', async () => {
    const { repository } = createRepository({
      async changeRole(_actorId, userId, role) {
        return {
          kind: 'changed',
          previousRole: UserRole.ADMIN,
          assignment: { userId, role, updatedAt: new Date() },
        };
      },
    });
    const service = createUserService(repository, undefined, invalidationSpy().accountAccess);

    const assignment = await service.assignRole('admin-id', 'other-admin', UserRole.USER, 'Hết nhiệm kỳ');
    assert.equal(assignment.role, UserRole.USER);
  });

  for (const [kind, statusCode, code] of [
    ['not-found', 404, 'USER_NOT_FOUND'],
    ['account-not-active', 409, 'ACCOUNT_NOT_ACTIVE'],
    ['unchanged', 409, 'ROLE_UNCHANGED'],
    ['last-admin', 409, 'LAST_ADMIN'],
  ] as const) {
    it(`maps ${kind} to ${statusCode} ${code} without invalidating the cache`, async () => {
      const { repository } = createRepository({
        async changeRole() {
          return { kind };
        },
      });
      const { accountAccess, invalidated } = invalidationSpy();
      const service = createUserService(repository, undefined, accountAccess);

      await assert.rejects(
        service.assignRole('admin-id', 'target-id', UserRole.USER, 'Lý do'),
        (error: unknown) =>
          error instanceof AppError && error.statusCode === statusCode && error.code === code
      );
      assert.deepEqual(invalidated, []);
    });
  }

  it('prevents an ADMIN from downgrading their own role before touching the repository', async () => {
    const { repository, calls } = createRepository();
    const service = createUserService(repository, undefined, invalidationSpy().accountAccess);

    await assert.rejects(
      service.assignRole('admin-id', 'admin-id', UserRole.MODERATOR, 'Tự hạ quyền'),
      (error: unknown) =>
        error instanceof AppError && error.statusCode === 409 && error.code === 'SELF_DEMOTION'
    );
    assert.deepEqual(calls, []);
  });

  it('invalidates cached access after approving a verification (C2)', async () => {
    const { repository } = createRepository();
    const { accountAccess, invalidated } = invalidationSpy();
    const service = createUserService(repository, new EventBus<UserEvents>(), accountAccess);

    await service.approveVerification('moderator-id', 'student-id');
    assert.deepEqual(invalidated, ['student-id']);
  });

  it('rejects a pending verification and saves the moderator and reason', async () => {
    const { repository, calls } = createRepository();
    const publishedEvents: any[] = [];
    const eventBus = new EventBus<UserEvents>();
    eventBus.subscribe('user.verification-reviewed', (e) => publishedEvents.push(e));

    const service = createUserService(repository, eventBus);

    const result = await service.rejectVerification(
      'moderator-id',
      'student-id',
      'Document is unclear'
    );

    assert.equal(result.status, VerificationStatus.TU_CHOI);
    assert.equal(result.rejectionReason, 'Document is unclear');
    assert.deepEqual(publishedEvents, [{
      userId: 'student-id',
      reviewerId: 'moderator-id',
      status: 'TU_CHOI',
      rejectionReason: 'Document is unclear',
    }]);
    assert.deepEqual(calls, [
      'verification-status:student-id',
      'review:student-id:moderator-id:TU_CHOI:Document is unclear',
    ]);
  });

  it('returns 404 when no verification exists', async () => {
    const { repository, calls } = createRepository({
      async getVerificationStatus() {
        return undefined;
      },
    });
    const service = createUserService(repository);

    await assert.rejects(
      service.approveVerification('moderator-id', 'missing-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
    assert.deepEqual(calls, []);
  });

  it('does not review a verification that is not pending', async () => {
    let reviewAttempted = false;
    const { repository, calls } = createRepository({
      async getVerificationStatus() {
        return VerificationStatus.TU_CHOI;
      },
      async reviewVerification() {
        reviewAttempted = true;
        return undefined;
      },
    });
    const service = createUserService(repository);

    await assert.rejects(
      service.approveVerification('moderator-id', 'student-id'),
      (error: unknown) => error instanceof AppError && error.statusCode === 409
    );
    assert.equal(reviewAttempted, false);
    assert.deepEqual(calls, []);
  });

  it('approves a pending verification and clears any rejection reason', async () => {
    const { repository } = createRepository();
    const publishedEvents: any[] = [];
    const eventBus = new EventBus<UserEvents>();
    eventBus.subscribe('user.verification-reviewed', (e) => publishedEvents.push(e));

    const service = createUserService(repository, eventBus);

    const result = await service.approveVerification('moderator-id', 'student-id');

    assert.equal(result.status, VerificationStatus.DA_XAC_THUC);
    assert.equal(result.rejectionReason, null);
    assert.deepEqual(publishedEvents, [{
      userId: 'student-id',
      reviewerId: 'moderator-id',
      status: 'DA_XAC_THUC',
    }]);
  });
});

describe('User request validation', () => {
  it('accepts USER, MODERATOR or ADMIN with a mandatory reason and requires a UUID user ID (C4)', () => {
    for (const role of [UserRole.USER, UserRole.MODERATOR, UserRole.ADMIN]) {
      assert.equal(AssignRoleSchema.safeParse({ role, reason: 'Lý do hợp lệ' }).success, true);
    }
    assert.equal(AssignRoleSchema.safeParse({ role: UserRole.MODERATOR }).success, false);
    assert.equal(AssignRoleSchema.safeParse({ role: UserRole.MODERATOR, reason: '   ' }).success, false);
    assert.equal(AssignRoleSchema.safeParse({ role: 'OWNER', reason: 'x' }).success, false);
    assert.equal(
      AssignRoleSchema.safeParse({ role: UserRole.USER, reason: 'x', extra: true }).success,
      false
    );
    assert.equal(UserIdParamsSchema.safeParse({ userId: 'not-a-uuid' }).success, false);
  });

  it('requires a non-blank rejection reason', () => {
    assert.equal(
      RejectVerificationSchema.safeParse({
        rejectionReason: 'Document is unclear',
      }).success,
      true
    );
    assert.equal(
      RejectVerificationSchema.safeParse({ rejectionReason: '  ' }).success,
      false
    );
  });

  it('requires a student-card storage path instead of an external URL (M17)', () => {
    assert.equal(SubmitVerificationSchema.safeParse({ cardPath }).success, true);
    assert.equal(SubmitVerificationSchema.safeParse({ cardPath: '  ' }).success, false);
    assert.equal(
      SubmitVerificationSchema.safeParse({ cardUrl: 'https://cdn.example.com/card.jpg' }).success,
      false
    );
  });
});

describe('User repository transactions (C4, Constraint-07, SEQ-28)', () => {
  const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const targetId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

  function createClient(options: {
    admins: string[];
    student: { accountStatus: string; userRole: { role: UserRole } | null } | null;
  }) {
    const calls: Array<{ operation: string; args: unknown }> = [];
    const transaction = {
      $queryRaw: async () => {
        calls.push({ operation: 'lock-admins', args: null });
        return options.admins.map((userId) => ({ user_id: userId }));
      },
      student: {
        findUnique: async (args: unknown) => {
          calls.push({ operation: 'student.findUnique', args });
          return options.student;
        },
      },
      userRoleAssignment: {
        upsert: async (args: { create: { userId: string; role: UserRole } }) => {
          calls.push({ operation: 'userRoleAssignment.upsert', args });
          return { ...args.create, updatedAt: new Date('2026-12-01T00:00:00.000Z') };
        },
      },
      lichSuXuLy: {
        create: async (args: unknown) => {
          calls.push({ operation: 'lichSuXuLy.create', args });
          return { id: 'audit-id' };
        },
      },
      verification: {
        updateMany: async (args: unknown) => {
          calls.push({ operation: 'verification.updateMany', args });
          return { count: 1 };
        },
        findUnique: async () => ({
          studentId: targetId,
          status: VerificationStatus.TU_CHOI,
          reviewerId: actorId,
          rejectionReason: 'Ảnh mờ',
          reviewedAt: new Date('2026-12-01T00:00:00.000Z'),
        }),
      },
    };
    const client = {
      $transaction: async (operation: (tx: typeof transaction) => Promise<unknown>) =>
        operation(transaction),
    } as unknown as PrismaClient;
    return { client, calls };
  }

  it('locks ADMIN rows, updates the role and writes lich_su_xu_ly in the same transaction', async () => {
    const { client, calls } = createClient({
      admins: [actorId],
      student: { accountStatus: 'HOAT_DONG', userRole: { role: UserRole.USER } },
    });
    const repository = createUserRepository(client);

    const result = await repository.changeRole(actorId, targetId, UserRole.MODERATOR, 'Bổ nhiệm');

    assert.equal(result.kind, 'changed');
    assert.deepEqual(calls.map((call) => call.operation), [
      'lock-admins',
      'student.findUnique',
      'userRoleAssignment.upsert',
      'lichSuXuLy.create',
    ]);
    assert.deepEqual(calls[3].args, {
      data: {
        nguoiThucHienId: actorId,
        loaiDoiTuong: 'PHAN_QUYEN',
        doiTuongId: targetId,
        sinhVienLienQuanId: targetId,
        hanhDong: 'DOI_QUYEN',
        giaTriCu: { role: UserRole.USER },
        giaTriMoi: { role: UserRole.MODERATOR },
        lyDo: 'Bổ nhiệm',
      },
      select: { id: true },
    });
  });

  it('refuses to demote the last ADMIN and writes nothing', async () => {
    const { client, calls } = createClient({
      admins: [targetId],
      student: { accountStatus: 'HOAT_DONG', userRole: { role: UserRole.ADMIN } },
    });
    const repository = createUserRepository(client);

    assert.deepEqual(
      await repository.changeRole(actorId, targetId, UserRole.USER, 'Hạ quyền'),
      { kind: 'last-admin' }
    );
    assert.equal(calls.some((call) => call.operation === 'userRoleAssignment.upsert'), false);
    assert.equal(calls.some((call) => call.operation === 'lichSuXuLy.create'), false);
  });

  it('allows demoting an ADMIN when another ADMIN remains', async () => {
    const { client } = createClient({
      admins: [actorId, targetId],
      student: { accountStatus: 'HOAT_DONG', userRole: { role: UserRole.ADMIN } },
    });
    const repository = createUserRepository(client);

    const result = await repository.changeRole(actorId, targetId, UserRole.USER, 'Hạ quyền');
    assert.equal(result.kind, 'changed');
  });

  it('refuses to grant MODERATOR to a locked account but allows demoting it', async () => {
    const locked = createClient({
      admins: [actorId],
      student: { accountStatus: 'TAM_KHOA', userRole: null },
    });
    assert.deepEqual(
      await createUserRepository(locked.client).changeRole(actorId, targetId, UserRole.MODERATOR, 'x'),
      { kind: 'account-not-active' }
    );

    const lockedModerator = createClient({
      admins: [actorId],
      student: { accountStatus: 'TAM_KHOA', userRole: { role: UserRole.MODERATOR } },
    });
    const result = await createUserRepository(lockedModerator.client)
      .changeRole(actorId, targetId, UserRole.USER, 'Tài khoản bị khóa');
    assert.equal(result.kind, 'changed');
  });

  it('returns unchanged and not-found without writing', async () => {
    const same = createClient({
      admins: [actorId],
      student: { accountStatus: 'HOAT_DONG', userRole: null },
    });
    assert.deepEqual(
      await createUserRepository(same.client).changeRole(actorId, targetId, UserRole.USER, 'x'),
      { kind: 'unchanged' }
    );

    const missing = createClient({ admins: [actorId], student: null });
    assert.deepEqual(
      await createUserRepository(missing.client).changeRole(actorId, targetId, UserRole.ADMIN, 'x'),
      { kind: 'not-found' }
    );
  });

  it('records a rejected verification with its reason in lich_su_xu_ly (SEQ-13)', async () => {
    const { client, calls } = createClient({ admins: [], student: null });
    const repository = createUserRepository(client);

    await repository.reviewVerification(targetId, actorId, VerificationStatus.TU_CHOI, 'Ảnh mờ');

    const audit = calls.find((call) => call.operation === 'lichSuXuLy.create');
    assert.deepEqual(audit?.args, {
      data: {
        nguoiThucHienId: actorId,
        loaiDoiTuong: 'XAC_THUC',
        doiTuongId: targetId,
        sinhVienLienQuanId: targetId,
        hanhDong: 'TU_CHOI_XAC_THUC',
        giaTriCu: { status: VerificationStatus.CHO_DUYET },
        giaTriMoi: { status: VerificationStatus.TU_CHOI },
        lyDo: 'Ảnh mờ',
      },
      select: { id: true },
    });
  });
});

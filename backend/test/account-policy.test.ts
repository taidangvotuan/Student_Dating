import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma, PrismaClient } from '@prisma/client';
import { EventBus } from '../src/shared/events/event-bus.js';
import type { ModerationEvents } from '../src/shared/events/moderation.events.js';
import {
  applySanctionInTransaction,
  createAccountPolicyRepository,
  type AccountPolicyRepository,
} from '../src/modules/account-policy/account-policy.repository.js';
import { createAccountPolicyService } from '../src/modules/account-policy/account-policy.service.js';
import { ChangeAccountStatusSchema } from '../src/modules/account-policy/account-policy.schemas.js';
import { startUnlockExpiredSuspensionsJob } from '../src/jobs/unlock-expired-suspensions.job.js';
import { AppError } from '../src/shared/errors/AppError.js';

const actorId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const studentId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const otherId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
const contentId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';

interface TargetState {
  accountStatus?: string;
  khoaDen?: Date | null;
  role?: string | null;
  exists?: boolean;
  hiddenCount?: number;
}

function createTransaction(target: TargetState = {}) {
  const operations: Array<{ name: string; args?: unknown }> = [];
  const record = (name: string, args?: unknown) => operations.push({ name, args });
  const transaction = {
    $queryRaw: async () => {
      record('lock-student');
      return target.exists === false ? [] : [{ id: studentId }];
    },
    student: {
      findUniqueOrThrow: async () => ({
        accountStatus: target.accountStatus ?? 'HOAT_DONG',
        khoaDen: target.khoaDen ?? null,
        userRole: target.role ? { role: target.role } : null,
      }),
      update: async (args: unknown) => {
        record('student.update', args);
        return {};
      },
    },
    profile: {
      update: async (args: unknown) => {
        record('profile.update', args);
        return {};
      },
      updateMany: async (args: unknown) => {
        record('profile.updateMany', args);
        return { count: 1 };
      },
    },
    anhHoSo: {
      updateMany: async (args: unknown) => {
        record('photo.hide', args);
        return { count: target.hiddenCount ?? 1 };
      },
    },
    message: {
      updateMany: async (args: unknown) => {
        record('message.hide', args);
        return { count: target.hiddenCount ?? 1 };
      },
    },
    kiemDuyetGioiThieu: {
      updateMany: async (args: unknown) => {
        record('bio.hide', args);
        return { count: target.hiddenCount ?? 1 };
      },
    },
    match: {
      updateManyAndReturn: async (args: unknown) => {
        record('match.cancel', args);
        return [{ id: 'match-1', studentAId: studentId, studentBId: otherId }];
      },
    },
    conversation: {
      updateMany: async (args: unknown) => {
        record('conversation.close', args);
        return { count: 1 };
      },
    },
    bienPhapApDung: {
      create: async (args: unknown) => {
        record('sanction.create', args);
        return { id: 'sanction-id' };
      },
    },
    lichSuXuLy: {
      create: async (args: { data: { hanhDong: string } }) => {
        record(`audit.${args.data.hanhDong}`, args);
        return { id: 'audit-id' };
      },
    },
  };
  return { transaction: transaction as unknown as Prisma.TransactionClient, operations };
}

describe('applySanctionInTransaction (C3, M6, SEQ-26, State-TaiKhoan)', () => {
  it('suspends the account, cancels all matches and records sanction + audit', async () => {
    const { transaction, operations } = createTransaction();
    const khoaDen = new Date('2027-01-01T00:00:00.000Z');

    const result = await applySanctionInTransaction(transaction, {
      actorId, studentId, bienPhap: 'TAM_KHOA', khoaDen, lyDo: 'Quấy rối', reportId: 'report-id',
    });

    assert.equal(result.accountStatus, 'TAM_KHOA');
    assert.equal(result.sessionRevoked, true);
    assert.deepEqual(result.cancelledMatches, [{ matchId: 'match-1', otherStudentId: otherId }]);
    assert.deepEqual(operations.map((operation) => operation.name), [
      'lock-student',
      'student.update',
      'match.cancel',
      'conversation.close',
      'sanction.create',
      'audit.AP_DUNG_BIEN_PHAP',
    ]);
    assert.deepEqual(operations[1].args, {
      where: { id: studentId },
      data: { accountStatus: 'TAM_KHOA', khoaDen },
    });
  });

  it('records a warning without changing the account or matches', async () => {
    const { transaction, operations } = createTransaction();

    const result = await applySanctionInTransaction(transaction, {
      actorId, studentId, bienPhap: 'CANH_CAO', lyDo: 'Ngôn từ không phù hợp',
    });

    assert.equal(result.sessionRevoked, false);
    assert.deepEqual(operations.map((operation) => operation.name), [
      'lock-student',
      'sanction.create',
      'audit.AP_DUNG_BIEN_PHAP',
    ]);
  });

  it('hides each supported content type owned by the sanctioned student (AN_NOI_DUNG)', async () => {
    for (const [type, expected] of [
      ['PHOTO', 'photo.hide'],
      ['MESSAGE', 'message.hide'],
      ['BIO', 'bio.hide'],
    ] as const) {
      const { transaction, operations } = createTransaction();
      await applySanctionInTransaction(transaction, {
        actorId, studentId, bienPhap: 'AN_NOI_DUNG', lyDo: 'Nội dung vi phạm',
        noiDungBiAn: { type, id: contentId },
      });
      assert.ok(operations.some((operation) => operation.name === expected), `${type} must be hidden`);
    }

    const { transaction, operations } = createTransaction();
    await applySanctionInTransaction(transaction, {
      actorId, studentId, bienPhap: 'AN_NOI_DUNG', lyDo: 'Hồ sơ vi phạm',
      noiDungBiAn: { type: 'PROFILE', id: studentId },
    });
    assert.deepEqual(operations.find((operation) => operation.name === 'profile.update')?.args, {
      where: { studentId },
      data: { visibility: 'BI_KHOA' },
    });
  });

  it('rejects content that does not belong to the student and writes no sanction', async () => {
    const missing = createTransaction({ hiddenCount: 0 });
    await assert.rejects(
      applySanctionInTransaction(missing.transaction, {
        actorId, studentId, bienPhap: 'AN_NOI_DUNG', lyDo: 'x', noiDungBiAn: { type: 'MESSAGE', id: contentId },
      }),
      (error: unknown) => error instanceof AppError && error.code === 'CONTENT_NOT_FOUND'
    );
    assert.equal(missing.operations.some((operation) => operation.name === 'sanction.create'), false);

    const otherProfile = createTransaction();
    await assert.rejects(
      applySanctionInTransaction(otherProfile.transaction, {
        actorId, studentId, bienPhap: 'AN_NOI_DUNG', lyDo: 'x', noiDungBiAn: { type: 'PROFILE', id: otherId },
      }),
      (error: unknown) => error instanceof AppError && error.code === 'CONTENT_NOT_OWNED'
    );
  });

  it('refuses staff targets, banned accounts and unknown students', async () => {
    for (const [state, code] of [
      [{ role: 'MODERATOR' }, 'TARGET_IS_STAFF'],
      [{ accountStatus: 'KHOA_VINH_VIEN' }, 'ACCOUNT_ALREADY_BANNED'],
      [{ exists: false }, 'USER_NOT_FOUND'],
    ] as const) {
      const { transaction } = createTransaction(state);
      await assert.rejects(
        applySanctionInTransaction(transaction, { actorId, studentId, bienPhap: 'CANH_CAO', lyDo: 'x' }),
        (error: unknown) => error instanceof AppError && error.code === code
      );
    }
  });
});

function createClient(target: TargetState = {}, expired: Array<{ id: string; khoa_den: Date }> = []) {
  const { transaction, operations } = createTransaction(target);
  const tx = transaction as unknown as Record<string, unknown>;
  const originalQueryRaw = tx.$queryRaw as () => Promise<unknown>;
  tx.$queryRaw = async (strings: TemplateStringsArray) =>
    strings.join('?').includes('SKIP LOCKED') ? expired : originalQueryRaw();
  const client = {
    $transaction: async (work: (value: unknown) => Promise<unknown>) => work(tx),
  } as unknown as PrismaClient;
  return { client, operations };
}

describe('AccountPolicyRepository (M10, SEQ-28, State-TaiKhoan)', () => {
  it('locks an active account, records the sanction for statistics and audits with a reason', async () => {
    const { client, operations } = createClient();
    const effects = await createAccountPolicyRepository(client).changeAccountStatus({
      actorId, studentId, status: 'KHOA_VINH_VIEN', lyDo: 'Lừa đảo nhiều lần',
    });

    assert.equal(effects.accountStatus, 'KHOA_VINH_VIEN');
    assert.equal(effects.cancelledMatches.length, 1);
    assert.ok(operations.some((operation) => operation.name === 'sanction.create'));
    assert.ok(operations.some((operation) => operation.name === 'audit.DOI_TRANG_THAI_TAI_KHOAN'));
  });

  it('unlocks with MO_KHOA_TAI_KHOAN and does not cancel matches again', async () => {
    const { client, operations } = createClient({ accountStatus: 'TAM_KHOA', khoaDen: new Date('2027-01-01') });
    await createAccountPolicyRepository(client).changeAccountStatus({
      actorId, studentId, status: 'HOAT_DONG', lyDo: 'Kháng nghị được chấp nhận',
    });

    assert.ok(operations.some((operation) => operation.name === 'audit.MO_KHOA_TAI_KHOAN'));
    assert.equal(operations.some((operation) => operation.name === 'match.cancel'), false);
  });

  it('deactivation hides the profile; reactivation returns it to BI_AN', async () => {
    const deactivate = createClient();
    await createAccountPolicyRepository(deactivate.client).changeAccountStatus({
      actorId, studentId, status: 'NGUNG_SU_DUNG', lyDo: 'Sinh viên yêu cầu',
    });
    assert.deepEqual(
      deactivate.operations.find((operation) => operation.name === 'profile.updateMany')?.args,
      { where: { studentId }, data: { visibility: 'NGUNG_SU_DUNG' } }
    );

    const reactivate = createClient({ accountStatus: 'NGUNG_SU_DUNG' });
    await createAccountPolicyRepository(reactivate.client).changeAccountStatus({
      actorId, studentId, status: 'HOAT_DONG', lyDo: 'Quay lại',
    });
    assert.deepEqual(
      reactivate.operations.find((operation) => operation.name === 'profile.updateMany')?.args,
      { where: { studentId, visibility: 'NGUNG_SU_DUNG' }, data: { visibility: 'BI_AN' } }
    );
  });

  it('rejects invalid transitions and locking staff accounts', async () => {
    await assert.rejects(
      createAccountPolicyRepository(createClient({ accountStatus: 'CHO_XAC_THUC' }).client)
        .changeAccountStatus({ actorId, studentId, status: 'HOAT_DONG', lyDo: 'x' }),
      (error: unknown) => error instanceof AppError && error.code === 'INVALID_STATUS_TRANSITION'
    );
    await assert.rejects(
      createAccountPolicyRepository(createClient({ role: 'ADMIN' }).client)
        .changeAccountStatus({ actorId, studentId, status: 'TAM_KHOA', khoaDen: new Date('2027-01-01'), lyDo: 'x' }),
      (error: unknown) => error instanceof AppError && error.code === 'TARGET_IS_STAFF'
    );
  });

  it('unlocks expired suspensions with a system audit entry', async () => {
    const { client, operations } = createClient({}, [{ id: studentId, khoa_den: new Date('2026-11-01') }]);

    const unlocked = await createAccountPolicyRepository(client).unlockExpiredSuspensions(new Date(), 100);

    assert.deepEqual(unlocked, [studentId]);
    const audit = operations.find((operation) => operation.name === 'audit.MO_KHOA_TAI_KHOAN');
    assert.equal((audit?.args as { data: { nguoiThucHienId: unknown } }).data.nguoiThucHienId, null);
  });
});

describe('AccountPolicyService (C1, M8, SEQ-26)', () => {
  function createService(repository: Partial<AccountPolicyRepository> = {}) {
    const calls: string[] = [];
    const eventBus = new EventBus<ModerationEvents>();
    eventBus.subscribe('moderation.sanction-applied', (event) => calls.push(`event:sanction:${event.bienPhap}`));
    eventBus.subscribe('moderation.account-status-changed', (event) =>
      calls.push(`event:status:${event.accountStatus}`)
    );
    const service = createAccountPolicyService({
      repository: {
        changeAccountStatus: async () => ({
          studentId, accountStatus: 'TAM_KHOA', khoaDen: new Date('2027-01-01'), sessionRevoked: true,
          cancelledMatches: [{ matchId: 'match-1', otherStudentId: otherId }],
        }),
        unlockExpiredSuspensions: async () => [studentId],
        ...repository,
      },
      accountAccess: { invalidate: async (id) => { calls.push(`invalidate:${id}`); } },
      disconnectUsers: (ids) => calls.push(`disconnect:${ids.join(',')}`),
      matching: {
        announceMatchesCancelled: (first, second, ids) => calls.push(`announce:${first}:${second}:${ids.join(',')}`),
      },
      eventBus,
    });
    return { service, calls };
  }

  it('applies post-commit effects in order: cache, sockets, match announcements, notification', async () => {
    const { service, calls } = createService();

    await service.changeAccountStatus(actorId, studentId, {
      status: 'TAM_KHOA', khoaDen: new Date('2027-01-01'), reason: 'Quấy rối',
    });

    assert.deepEqual(calls, [
      `invalidate:${studentId}`,
      `disconnect:${studentId}`,
      `announce:${studentId}:${otherId}:match-1`,
      'event:status:TAM_KHOA',
    ]);
  });

  it('does not disconnect sockets for a warning-only sanction', async () => {
    const { service, calls } = createService();

    await service.afterSanctionCommitted({
      sanctionId: 's', bienPhap: 'CANH_CAO', studentId, accountStatus: 'HOAT_DONG',
      khoaDen: null, sessionRevoked: false, cancelledMatches: [],
    }, 'report-id');

    assert.deepEqual(calls, [`invalidate:${studentId}`, 'event:sanction:CANH_CAO']);
  });

  it('notifies and invalidates every unlocked account', async () => {
    const { service, calls } = createService();

    assert.equal(await service.unlockExpiredSuspensions(new Date()), 1);
    assert.deepEqual(calls, [`invalidate:${studentId}`, 'event:status:HOAT_DONG']);
  });

  it('validates admin status changes (reason required, khoaDen only with TAM_KHOA)', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    assert.equal(ChangeAccountStatusSchema.safeParse({ status: 'TAM_KHOA', khoaDen: future, reason: 'x' }).success, true);
    assert.equal(ChangeAccountStatusSchema.safeParse({ status: 'TAM_KHOA', reason: 'x' }).success, false);
    assert.equal(ChangeAccountStatusSchema.safeParse({ status: 'HOAT_DONG' }).success, false);
    assert.equal(ChangeAccountStatusSchema.safeParse({ status: 'HOAT_DONG', khoaDen: future, reason: 'x' }).success, false);
    assert.equal(ChangeAccountStatusSchema.safeParse({ status: 'CHO_XAC_THUC', reason: 'x' }).success, false);
  });
});

describe('Unlock expired suspensions job', () => {
  it('never runs two passes at the same time and survives failures', async () => {
    let running = 0;
    let maxConcurrent = 0;
    let calls = 0;
    let release: () => void = () => {};
    const blocker = new Promise<void>((resolve) => { release = resolve; });
    const stop = startUnlockExpiredSuspensionsJob(async () => {
      calls += 1;
      running += 1;
      maxConcurrent = Math.max(maxConcurrent, running);
      if (calls === 1) await blocker;
      running -= 1;
      if (calls === 2) throw new Error('database unavailable');
      return 0;
    }, 5);

    await new Promise((resolve) => setTimeout(resolve, 25));
    release();
    await new Promise((resolve) => setTimeout(resolve, 25));
    stop();

    assert.equal(maxConcurrent, 1);
    assert.ok(calls >= 2);
  });
});

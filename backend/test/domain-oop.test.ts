import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AdminService } from '../src/modules/admin/admin.service.js';
import { adminRepository } from '../src/modules/admin/admin.repository.js';
import { moderationRepository } from '../src/modules/admin/admin.moderation.js';
import { createUserService } from '../src/modules/user/user.service.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { Match, StudentPair } from '../src/modules/matching/match.domain.js';
import {
  ModerationActionStrategyRegistry,
  Report,
  type ModerationActionStrategy,
} from '../src/modules/report/report.domain.js';

const a = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const b = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const reviewer = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
const failsWith = (code: number) => (error: unknown) =>
  error instanceof AppError && error.statusCode === code;

describe('StudentPair', () => {
  it('canonicalizes both directions and casing without changing membership', () => {
    const pair = new StudentPair(b.toUpperCase(), a);
    assert.deepEqual(pair.toKey(), { studentAId: a, studentBId: b });
    assert.equal(pair.lockKey, new StudentPair(a, b).lockKey);
    assert.equal(pair.lockKey, `${a}:${b}`);
    assert.ok(pair.contains(a.toUpperCase()) && pair.contains(b));
    assert.equal(pair.contains(reviewer), false);
    assert.ok(Object.isFrozen(pair));
  });

  it('rejects a self-pair and malformed UUIDs', () => {
    assert.throws(() => new StudentPair(a, a.toUpperCase()), failsWith(422));
    assert.throws(() => new StudentPair('invalid', b), failsWith(422));
  });
});

describe('Match', () => {
  const pair = new StudentPair(a, b);
  it('cannot establish a blocked or one-sided match or activate a cancelled match', () => {
    const match = new Match(null, pair);
    assert.equal(match.establishOrRestore(false, false), false);
    assert.equal(match.establishOrRestore(true, true), false);
    assert.equal(match.isActiveForMessaging(), false);
    assert.throws(() => match.markActive(), failsWith(409));
    assert.equal(match.status, 'DA_HUY');
  });

  it('preserves identity and ongoing state on retry, and restores only after fresh mutual likes', () => {
    const match = new Match('m', pair, 'DA_GHEP_DOI');
    assert.equal(match.isActiveForMessaging(), true);
    match.markActive();
    assert.equal(match.establishOrRestore(true, false), false);
    assert.equal(match.status, 'DANG_HOAT_DONG');
    assert.equal(match.cancel(), true);
    assert.equal(match.cancel(), false);
    assert.equal(match.isActiveForMessaging(), false);
    assert.equal(match.establishOrRestore(true, false), true);
    assert.equal(match.status, 'DA_GHEP_DOI');
    assert.equal(match.id, 'm');
    assert.equal(match.pair, pair);
  });
});

describe('Report', () => {
  const props = { id: 'r', reporterId: a, reportedStudentId: b, status: 'CHO_DUYET' } as const;
  const resolve = { status: 'DA_XU_LY', decision: 'Spam', moderationAction: 'WARN' } as const;

  it('rejects self-reporting and both conflicted reviewers regardless of case', () => {
    assert.throws(() => new Report({ ...props, reportedStudentId: a.toUpperCase() }), failsWith(409));
    const report = new Report(props);
    for (const id of [a, b]) {
      assert.throws(() => report.review(id.toUpperCase(), resolve), failsWith(403));
    }
    assert.equal(report.status, 'CHO_DUYET');
  });

  it('allows processing once and never reopens a resolved report', () => {
    const report = new Report(props);
    report.review(reviewer, { status: 'DANG_XU_LY' });
    assert.throws(() => report.review(reviewer, { status: 'DANG_XU_LY' }), failsWith(409));
    report.review(reviewer, resolve);
    assert.equal(report.status, 'DA_XU_LY');
    assert.throws(() => report.review(reviewer, { status: 'BAC_BO' }), failsWith(409));
  });

  it('requires a resolution and forbids sanctions on dismissal', () => {
    const report = new Report(props);
    assert.throws(() => report.review(reviewer, { status: 'DA_XU_LY' }), failsWith(422));
    assert.throws(() => report.review(reviewer, { ...resolve, status: 'BAC_BO' }), failsWith(422));
    report.review(reviewer, { status: 'BAC_BO' });
    assert.equal(report.status, 'BAC_BO');
    assert.throws(() => report.review(reviewer, resolve), failsWith(409));
  });
});

describe('ModerationActionStrategyRegistry', () => {
  const registry = new ModerationActionStrategyRegistry();
  const target = { role: 'USER', account_status: 'HOAT_DONG' };
  const subject = { target, context: {} };

  it('distinguishes closing, warning and banning, and protects staff', () => {
    assert.equal(registry.get('CLOSE').plan({ context: {} }), null);
    assert.deepEqual(registry.get('WARN').plan(subject), {});
    assert.deepEqual(registry.get('BAN').plan(subject), { accountStatus: 'KHOA_VINH_VIEN' });
    for (const action of ['WARN', 'SUSPEND', 'BAN', 'HIDE_CONTENT'] as const) {
      assert.throws(() => registry.get(action).plan({
        ...subject, target: { ...target, role: 'ADMIN' },
      }), failsWith(409));
    }
  });

  it('requires a future expiry and cannot downgrade a permanent ban', () => {
    const suspend = registry.get('SUSPEND');
    for (const endsAt of [undefined, 'invalid', '2000-01-01T00:00:00Z']) {
      assert.throws(() => suspend.plan({ ...subject, endsAt }), failsWith(422));
    }
    const future = { ...subject, endsAt: '2099-01-01T00:00:00Z' };
    assert.deepEqual(suspend.plan(future), { accountStatus: 'TAM_KHOA' });
    assert.throws(() => suspend.plan({
      ...future, target: { ...target, account_status: 'KHOA_VINH_VIEN' },
    }), failsWith(409));
  });

  it('plans only supported content targets', () => {
    const hide = registry.get('HIDE_CONTENT');
    assert.deepEqual(hide.plan(subject), { hide: { type: 'PROFILE' } });
    for (const type of ['IMAGE', 'MESSAGE']) {
      const context = { type, id: a };
      assert.deepEqual(hide.plan({ target, context }), { hide: context });
    }
    for (const context of [{ type: 'IMAGE', id: 'bad' }, { type: 'CONVERSATION' }]) {
      assert.throws(() => hide.plan({ target, context }), failsWith(422));
    }
  });

  it('dispatches an injected strategy and rejects missing or duplicate registrations', () => {
    const custom: ModerationActionStrategy = {
      action: 'WARN', requiresSubject: false, plan: () => null,
    };
    const local = new ModerationActionStrategyRegistry([custom]);
    assert.equal(local.get('WARN').plan(subject), null);
    assert.throws(() => local.get('BAN'), failsWith(422));
    assert.throws(() => new ModerationActionStrategyRegistry([custom, custom]));
  });
});

describe('User and admin services', () => {
  it('returns operational counts and delegates both role endpoints to the same policy', async () => {
    const counts = { pendingMatches: 4, retryingMatches: 1, overdueReports: 2 };
    const admin = new AdminService({
      ...adminRepository,
      async assignRole(actor, id, input) {
        assert.equal(actor, reviewer);
        assert.equal(input.reason, 'Rotation');
        return { userId: id, role: input.role };
      },
    });
    const user = createUserService({ operations: async () => counts }, admin);
    assert.deepEqual(user.me(a), { id: a, role: 'USER', emailVerified: true });
    assert.deepEqual(await user.operations(), counts);
    const role = { role: 'MODERATOR', reason: 'Rotation' } as const;
    assert.deepEqual(await user.assignRole(reviewer, a, role), await admin.assignRole(reviewer, a, role));
  });

  it('propagates a stale revision error from the moderation transaction', async () => {
    const admin = new AdminService(adminRepository, {
      ...moderationRepository,
      async review(actor, id, input) {
        assert.deepEqual([actor, id, input.version], [reviewer, b, 3]);
        throw new AppError(409, 'Revision changed; reload before reviewing.');
      },
    });
    await assert.rejects(admin.review(reviewer, b, {
      version: 3, decision: 'APPROVED', reason: 'Reviewed',
    }), failsWith(409));
  });
});

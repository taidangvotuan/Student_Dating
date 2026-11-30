import { logger } from '../../shared/logger/logger.js';
import {
  invalidateAccountAccess,
  type AccountAccessService,
} from '../../shared/auth/account-access.service.js';
import { disconnectRealtimeUsers } from '../../shared/realtime/realtime.session.js';
import type { EventBus } from '../../shared/events/event-bus.js';
import {
  moderationEventBus,
  type ModerationEvents,
} from '../../shared/events/moderation.events.js';
import {
  announceMatchesCancelled,
  type MatchingService,
} from '../matching/matching.service.js';
import {
  accountPolicyRepository,
  type AccountPolicyRepository,
  type AccountRestrictionEffects,
  type SanctionResult,
} from './account-policy.repository.js';
import type { ChangeAccountStatusBody } from './account-policy.schemas.js';

export interface AccountPolicyDependencies {
  readonly repository: AccountPolicyRepository;
  readonly accountAccess: Pick<AccountAccessService, 'invalidate'>;
  readonly disconnectUsers: (userIds: readonly string[]) => void;
  readonly matching: Pick<MatchingService, 'announceMatchesCancelled'>;
  readonly eventBus: EventBus<ModerationEvents>;
}

export const UNLOCK_BATCH_SIZE = 100;

export function createAccountPolicyService(
  dependencies: AccountPolicyDependencies = {
    repository: accountPolicyRepository,
    accountAccess: { invalidate: invalidateAccountAccess },
    disconnectUsers: disconnectRealtimeUsers,
    matching: { announceMatchesCancelled },
    eventBus: moderationEventBus,
  }
) {
  const { repository, accountAccess, disconnectUsers, matching, eventBus } = dependencies;

  /**
   * C1 / Constraint-05: chạy sau khi transaction commit. Trạng thái mới có hiệu lực ngay ở
   * request kế tiếp (xóa cache) và trên socket đang mở (ngắt kết nối).
   */
  async function applyRestrictionEffects(effects: AccountRestrictionEffects): Promise<void> {
    await accountAccess.invalidate(effects.studentId);
    if (effects.sessionRevoked) {
      try {
        disconnectUsers([effects.studentId]);
      } catch (error) {
        logger.error('[Account Policy] Disconnect sockets failed', {
          action: 'account_policy.disconnect.failed',
          studentId: effects.studentId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    for (const match of effects.cancelledMatches) {
      matching.announceMatchesCancelled(effects.studentId, match.otherStudentId, [match.matchId]);
    }
  }

  /** M8 / SEQ-26: gọi sau khi transaction xử lý báo cáo commit. */
  async function afterSanctionCommitted(result: SanctionResult, reportId: string | null) {
    await applyRestrictionEffects(result);
    eventBus.publish('moderation.sanction-applied', {
      studentId: result.studentId,
      bienPhap: result.bienPhap,
      reportId,
      khoaDen: result.khoaDen?.toISOString() ?? null,
    });
    logger.info('[Account Policy] Sanction applied', {
      action: 'account_policy.sanction.applied',
      studentId: result.studentId,
      bienPhap: result.bienPhap,
      accountStatus: result.accountStatus,
      cancelledMatchCount: result.cancelledMatches.length,
    });
  }

  // M10 / SEQ-28: Admin đổi trạng thái tài khoản.
  async function changeAccountStatus(
    actorId: string,
    studentId: string,
    body: ChangeAccountStatusBody
  ) {
    const effects = await repository.changeAccountStatus({
      actorId,
      studentId,
      status: body.status,
      khoaDen: body.khoaDen,
      lyDo: body.reason,
    });
    await applyRestrictionEffects(effects);
    eventBus.publish('moderation.account-status-changed', {
      studentId,
      accountStatus: effects.accountStatus,
      khoaDen: effects.khoaDen?.toISOString() ?? null,
    });
    logger.info('[Account Policy] Account status changed', {
      action: 'account_policy.status.changed',
      actorId,
      studentId,
      accountStatus: effects.accountStatus,
    });
    return {
      studentId,
      accountStatus: effects.accountStatus,
      khoaDen: effects.khoaDen,
      cancelledMatchCount: effects.cancelledMatches.length,
    };
  }

  // State-TaiKhoan: TAM_KHOA → HOAT_DONG khi khoa_den đã qua.
  async function unlockExpiredSuspensions(now: Date = new Date()): Promise<number> {
    const unlocked = await repository.unlockExpiredSuspensions(now, UNLOCK_BATCH_SIZE);
    for (const studentId of unlocked) {
      await accountAccess.invalidate(studentId);
      eventBus.publish('moderation.account-status-changed', {
        studentId,
        accountStatus: 'HOAT_DONG',
        khoaDen: null,
      });
    }
    if (unlocked.length > 0) {
      logger.info('[Account Policy] Expired suspensions unlocked', {
        action: 'account_policy.unlock.expired',
        count: unlocked.length,
      });
    }
    return unlocked.length;
  }

  return { afterSanctionCommitted, changeAccountStatus, unlockExpiredSuspensions };
}

export type AccountPolicyService = ReturnType<typeof createAccountPolicyService>;

const accountPolicyService = createAccountPolicyService();

export const afterSanctionCommitted = accountPolicyService.afterSanctionCommitted;
export const changeAccountStatus = accountPolicyService.changeAccountStatus;
export const unlockExpiredSuspensions = accountPolicyService.unlockExpiredSuspensions;

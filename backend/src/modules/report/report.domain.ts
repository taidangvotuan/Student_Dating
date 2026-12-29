import type { AccountStatus, ReportStatus } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../shared/errors/AppError.js';
import type { ReviewReportBody } from './report.schemas.js';

type Review = Omit<ReviewReportBody, 'version'>;
type ReportState = {
  readonly id: string;
  readonly reporterId: string;
  readonly reportedStudentId: string;
  readonly status: ReportStatus;
};

export class Report {
  private readonly reporterId: string;
  private readonly reportedStudentId: string;
  private _status: ReportStatus;
  readonly id: string;

  constructor(state: ReportState) {
    Report.assertDistinct(state.reporterId, state.reportedStudentId);
    this.id = state.id;
    this.reporterId = state.reporterId.toLowerCase();
    this.reportedStudentId = state.reportedStudentId.toLowerCase();
    this._status = state.status;
  }

  static assertDistinct(reporterId: string, reportedStudentId: string): void {
    if (reporterId.toLowerCase() === reportedStudentId.toLowerCase()) {
      throw new AppError(409, 'You cannot report yourself.');
    }
  }

  get status() { return this._status; }

  isOpen(): boolean {
    return this.status === 'CHO_DUYET' || this.status === 'DANG_XU_LY';
  }

  review(reviewerId: string, input: Review): void {
    const reviewer = reviewerId.toLowerCase();
    if (reviewer === this.reporterId || reviewer === this.reportedStudentId) {
      throw new AppError(403, 'Cannot review a report involving yourself.');
    }
    if (!this.isOpen()) throw new AppError(409, 'Only active reports can be reviewed.');
    if (this.status === input.status) {
      throw new AppError(409, 'The report is already being processed.');
    }
    if (input.status === 'DA_XU_LY') {
      if (!input.decision?.trim() || !input.moderationAction) {
        throw new AppError(422, 'Resolution requires a decision and an action.');
      }
    } else if (input.moderationAction) {
      throw new AppError(422, 'Moderation actions require a resolved report.');
    }
    if (input.endsAt !== undefined && input.moderationAction !== 'SUSPEND') {
      throw new AppError(422, 'Only suspensions may expire.');
    }
    this._status = input.status;
  }
}

type Action = NonNullable<Review['moderationAction']>;
type Subject = { readonly role: string; readonly account_status: string };
type PlanInput = {
  readonly target?: Subject;
  readonly context: unknown;
  readonly endsAt?: string;
};
type HiddenContent = { type: 'PROFILE' } | { type: 'MESSAGE' | 'IMAGE'; id: string };
type SanctionPlan = {
  readonly accountStatus?: Extract<AccountStatus, 'TAM_KHOA' | 'KHOA_VINH_VIEN'>;
  readonly hide?: HiddenContent;
};

export interface ModerationActionStrategy {
  readonly action: Action;
  readonly requiresSubject: boolean;
  /** Null closes without a sanction. An empty plan still records and notifies a warning. */
  plan(input: PlanInput): SanctionPlan | null;
}

class CloseStrategy implements ModerationActionStrategy {
  readonly action = 'CLOSE';
  readonly requiresSubject = false;
  plan(): null { return null; }
}

abstract class SanctionStrategy implements ModerationActionStrategy {
  abstract readonly action: Action;
  readonly requiresSubject = true;

  plan(input: PlanInput): SanctionPlan {
    if (!input.target || input.target.role !== 'USER') {
      throw new AppError(409, 'Staff accounts require administrative role review first.');
    }
    return this.effect(input, input.target);
  }

  protected abstract effect(input: PlanInput, target: Subject): SanctionPlan;
}

class WarnStrategy extends SanctionStrategy {
  readonly action = 'WARN';
  protected effect(): SanctionPlan { return {}; }
}

class BanStrategy extends SanctionStrategy {
  readonly action = 'BAN';
  protected effect(): SanctionPlan { return { accountStatus: 'KHOA_VINH_VIEN' }; }
}

class SuspendStrategy extends SanctionStrategy {
  readonly action = 'SUSPEND';

  protected effect(input: PlanInput, target: Subject): SanctionPlan {
    if (!input.endsAt || !(Date.parse(input.endsAt) > Date.now())) {
      throw new AppError(422, 'Suspension requires a future expiration.');
    }
    if (target.account_status === 'KHOA_VINH_VIEN') {
      throw new AppError(409, 'A permanent ban cannot be replaced by suspension.');
    }
    return { accountStatus: 'TAM_KHOA' };
  }
}

class HideContentStrategy extends SanctionStrategy {
  readonly action = 'HIDE_CONTENT';

  protected effect({ context }: PlanInput): SanctionPlan {
    if (context == null || (typeof context === 'object' && !('type' in context))) {
      return { hide: { type: 'PROFILE' } };
    }
    const parsed = z.object({ type: z.string(), id: z.unknown().optional() }).safeParse(context);
    if (parsed.success) {
      const { type, id } = parsed.data;
      if (type === 'PROFILE') return { hide: { type } };
      if (type === 'IMAGE' || type === 'MESSAGE') {
        const uuid = z.uuid().safeParse(id);
        if (!uuid.success) {
          throw new AppError(422, `The report has no valid ${type.toLowerCase()} to hide.`);
        }
        return { hide: { type, id: uuid.data } };
      }
    }
    throw new AppError(422, 'This report context has no content that can be hidden.');
  }
}

export class ModerationActionStrategyRegistry {
  private readonly strategies = new Map<Action, ModerationActionStrategy>();

  constructor(strategies: readonly ModerationActionStrategy[] = [
    new CloseStrategy(), new WarnStrategy(), new HideContentStrategy(),
    new SuspendStrategy(), new BanStrategy(),
  ]) {
    for (const strategy of strategies) {
      if (this.strategies.has(strategy.action)) throw new Error('Duplicate moderation strategy.');
      this.strategies.set(strategy.action, strategy);
    }
  }

  get(action: Action): ModerationActionStrategy {
    const strategy = this.strategies.get(action);
    if (!strategy) throw new AppError(422, 'Unsupported moderation action.');
    return strategy;
  }
}

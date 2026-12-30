import { getAnalytics } from './admin.analytics.js';
import { analyticsCsv } from './admin.csv.js';
import { moderationRepository } from './admin.moderation.js';
import { adminRepository } from './admin.repository.js';
import type { AnalyticsQuery } from './admin.schemas.js';

type AdminArgs<K extends keyof typeof adminRepository> = Parameters<typeof adminRepository[K]>;
type ModerationArgs<K extends keyof typeof moderationRepository> = Parameters<typeof moderationRepository[K]>;

export class AdminService {
  constructor(
    private readonly repository = adminRepository,
    private readonly moderation = moderationRepository,
    private readonly loadAnalytics = getAnalytics
  ) {}

  assignCase(...args: AdminArgs<'assignCase'>) { return this.repository.assignCase(...args); }
  accounts(...args: AdminArgs<'accounts'>) { return this.repository.accounts(...args); }
  lookupAccount(...args: AdminArgs<'lookupAccount'>) { return this.repository.lookupAccount(...args); }
  assignRole(...args: AdminArgs<'assignRole'>) { return this.repository.assignRole(...args); }
  restore(...args: AdminArgs<'restore'>) { return this.repository.restore(...args); }
  restoreProfile(...args: AdminArgs<'restoreProfile'>) { return this.repository.restoreProfile(...args); }
  restoreImage(...args: AdminArgs<'restoreImage'>) { return this.repository.restoreImage(...args); }
  interests() { return this.repository.interests(); }
  saveInterest(...args: AdminArgs<'saveInterest'>) { return this.repository.saveInterest(...args); }
  saveGroup(...args: AdminArgs<'saveGroup'>) { return this.repository.saveGroup(...args); }
  settings() { return this.repository.settings(); }
  updateSettings(...args: AdminArgs<'updateSettings'>) { return this.repository.updateSettings(...args); }
  semesters() { return this.repository.semesters(); }
  createSemester(...args: AdminArgs<'createSemester'>) { return this.repository.createSemester(...args); }

  profiles(...args: ModerationArgs<'profiles'>) { return this.moderation.profiles(...args); }
  profile(...args: ModerationArgs<'profile'>) { return this.moderation.profile(...args); }
  claim(...args: ModerationArgs<'claim'>) { return this.moderation.claim(...args); }
  review(...args: ModerationArgs<'review'>) { return this.moderation.review(...args); }

  analytics(query: AnalyticsQuery) { return this.loadAnalytics(query); }

  async exportAnalytics(query: AnalyticsQuery): Promise<string> {
    const result = await this.analytics(query);
    return analyticsCsv(result.reports);
  }
}

export const adminService = new AdminService();

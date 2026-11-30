import type { AccountStatus, BienPhapXuLy } from '@prisma/client';
import { EventBus } from './event-bus.js';

/** M8 / SEQ-26: phát sau khi transaction áp dụng biện pháp đã commit. */
export interface SanctionAppliedEvent {
  studentId: string;
  bienPhap: BienPhapXuLy;
  reportId: string | null;
  khoaDen: string | null;
}

/** SEQ-28: Admin đổi trạng thái hoặc job mở khóa TAM_KHOA hết hạn. */
export interface AccountStatusChangedEvent {
  studentId: string;
  accountStatus: AccountStatus;
  khoaDen: string | null;
}

/** SEQ-27: kiểm duyệt viên ra quyết định với ảnh hoặc phần giới thiệu. */
export interface ContentReviewedEvent {
  studentId: string;
  contentType: 'ANH_HO_SO' | 'GIOI_THIEU';
  contentId: string;
  decision: 'DUYET' | 'TU_CHOI' | 'AN';
}

export interface ModerationEvents {
  'moderation.sanction-applied': SanctionAppliedEvent;
  'moderation.account-status-changed': AccountStatusChangedEvent;
  'moderation.content-reviewed': ContentReviewedEvent;
}

export const moderationEventBus = new EventBus<ModerationEvents>();

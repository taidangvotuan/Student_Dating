import type { NotificationType, NotificationStatus } from '@prisma/client';

/**
 * Shared notification event representation.
 * Notice: Zero static text columns (title, body, etc. are omitted by design).
 */
export interface NotificationEventEntity {
  readonly id: string;
  readonly type: NotificationType;
  readonly actorId: string | null;
  readonly matchId: string | null;
  readonly conversationId: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: Date;
}

/**
 * Per-recipient delivery receipt and inbox status.
 */
export interface NotificationRecipientEntity {
  readonly id: string;
  readonly notificationId: string;
  readonly recipientId: string;
  readonly status: NotificationStatus;
  readonly readAt: Date | null;
  readonly createdAt: Date;
}

/**
 * Shape returned to client when querying notification inbox.
 */
export interface NotificationInboxItem {
  readonly id: string; // notification_recipients.id
  readonly notificationId: string;
  readonly type: NotificationType;
  readonly status: NotificationStatus;
  readonly createdAt: string;
  readonly readAt: string | null;
  readonly references: {
    readonly matchId?: string;
    readonly conversationId?: string;
    readonly actorId?: string;
  };
  readonly actorProfile?: {
    readonly fullName: string;
  };
  /** Only on DUOC_THICH: the like still waits for the recipient to like back or skip. */
  readonly canRespond?: boolean;
  readonly title: string;
  readonly body: string;
}

export interface NotificationPageResult {
  readonly items: readonly NotificationInboxItem[];
  readonly nextCursor?: string;
  readonly unreadCount: number;
}

export interface CreateNotificationInput {
  readonly type: Exclude<
    NotificationType,
    'XAC_THUC_CHO_DUYET' | 'XAC_THUC_DUYET' | 'XAC_THUC_TU_CHOI'
  >;
  readonly recipientIds: readonly string[];
  readonly actorId?: string;
  readonly matchId?: string;
  readonly conversationId?: string;
  readonly metadata?: Record<string, unknown>;
}

/**
 * Dynamic message rendering dictionary.
 * Maps (NotificationType, actorName, locale) -> localized title & body
 * completely separated from persistent storage.
 */
export function formatNotificationText(
  type: NotificationType,
  actorName?: string,
  locale: 'vi' | 'en' = 'vi'
): { title: string; body: string } {
  if (locale === 'en') {
    switch (type) {
      case 'GHEP_DOI':
        return {
          title: 'New Match!',
          body: actorName
            ? `You and ${actorName} have matched. Say hello!`
            : 'You have a new mutual match. Say hello!',
        };
      case 'HUY_GHEP_DOI':
        return {
          title: 'Match Cancelled',
          body: 'A match has been cancelled.',
        };
      case 'TIN_NHAN_MOI':
        return {
          title: 'New Message',
          body: actorName
            ? `${actorName} sent you a message.`
            : 'You received a new message.',
        };
      case 'XAC_THUC_DUYET':
        return {
          title: 'Past Verification Approved',
          body: 'A previous student verification request was approved.',
        };
      case 'XAC_THUC_TU_CHOI':
        return {
          title: 'Past Verification Rejected',
          body: 'A previous student verification request was rejected.',
        };
      case 'XAC_THUC_CHO_DUYET':
        return {
          title: 'Past Verification Submitted',
          body: 'A previous student verification request was received for review.',
        };
      case 'BAO_CAO_TIEP_NHAN':
        return {
          title: 'Report Received',
          body: 'Your report has been received and is waiting for moderator review.',
        };
      case 'BAO_CAO_CAP_NHAT':
        return {
          title: 'Report Status Updated',
          body: 'The status of your report has been updated.',
        };
      case 'DUOC_THICH':
        return {
          title: 'Someone likes you',
          body: actorName
            ? `${actorName} liked you. View their profile and decide whether to like them back.`
            : 'Someone liked you. View their profile and decide whether to like them back.',
        };
    }
  }

  // Default: Vietnamese ('vi')
  switch (type) {
    case 'GHEP_DOI':
      return {
        title: 'Tương hợp mới!',
        body: actorName
          ? `Bạn và ${actorName} đã tương hợp với nhau. Hãy bắt đầu trò chuyện!`
          : 'Bạn có một tương hợp mới. Hãy bắt đầu trò chuyện!',
      };
    case 'HUY_GHEP_DOI':
      return {
        title: 'Ghép đôi đã hủy',
        body: 'Một kết nối ghép đôi đã bị hủy.',
      };
    case 'TIN_NHAN_MOI':
      return {
        title: 'Tin nhắn mới',
        body: actorName
          ? `${actorName} đã gửi tin nhắn cho bạn.`
          : 'Bạn nhận được một tin nhắn mới.',
      };
    case 'XAC_THUC_DUYET':
      return {
        title: 'Đã duyệt yêu cầu xác thực trước đây',
        body: 'Một yêu cầu xác thực sinh viên trước đây đã được duyệt.',
      };
    case 'XAC_THUC_TU_CHOI':
      return {
        title: 'Đã từ chối yêu cầu xác thực trước đây',
        body: 'Một yêu cầu xác thực sinh viên trước đây đã bị từ chối.',
      };
    case 'XAC_THUC_CHO_DUYET':
      return {
        title: 'Đã tiếp nhận yêu cầu xác thực trước đây',
        body: 'Một yêu cầu xác thực sinh viên trước đây đã được tiếp nhận để xét duyệt.',
      };
    case 'BAO_CAO_TIEP_NHAN':
      return {
        title: 'Đã tiếp nhận báo cáo',
        body: 'Báo cáo của bạn đã được tiếp nhận và đang chờ kiểm duyệt.',
      };
    case 'BAO_CAO_CAP_NHAT':
      return {
        title: 'Cập nhật báo cáo',
        body: 'Trạng thái báo cáo của bạn đã được cập nhật.',
      };
    case 'DUOC_THICH':
      return {
        title: 'Có người thích bạn',
        body: actorName
          ? `${actorName} đã thích bạn. Xem hồ sơ và quyết định có thích lại không.`
          : 'Có người đã thích bạn. Xem hồ sơ và quyết định có thích lại không.',
      };
  }
}

import { logger } from '../../shared/logger/logger.js';
import {
  reportEventBus,
  type ReportReviewedEvent,
  type ReportSubmittedEvent,
} from '../../shared/events/report.events.js';
import {
  notificationService,
  type NotificationService,
} from './notification.service.js';

type ErrorReporter = (eventName: string, payload: unknown, error: unknown) => void;

const defaultReportError: ErrorReporter = (eventName, payload, error) => {
  logger.error(`[Notification Listener] Handle ${eventName} event failed`, {
    eventName,
    payload,
    error: error instanceof Error ? error.message : String(error),
  });
};

export function registerReportNotificationListener(
  reportBus = reportEventBus,
  service: Pick<
    NotificationService,
    'notifyReportSubmitted' | 'notifyReportReviewed'
  > = notificationService
): () => void {
  const unsubscribeSubmitted = reportBus.subscribe(
    'report.submitted',
    (event: ReportSubmittedEvent) => {
      void service.notifyReportSubmitted(event.reporterId).catch((error: unknown) => {
        defaultReportError('report.submitted', event, error);
      });
    }
  );
  const unsubscribeReviewed = reportBus.subscribe(
    'report.reviewed',
    (event: ReportReviewedEvent) => {
      void service.notifyReportReviewed(event.reporterId, event.status).catch(
        (error: unknown) => {
          defaultReportError('report.reviewed', event, error);
        }
      );
    }
  );

  return () => {
    unsubscribeSubmitted();
    unsubscribeReviewed();
  };
}

let unregisterReportNotificationListener: (() => void) | undefined;

export function initializeNotificationModule(): void {
  if (unregisterReportNotificationListener) {
    return;
  }
  unregisterReportNotificationListener = registerReportNotificationListener();
}

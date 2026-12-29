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
): () => Promise<void> {
  const pending = new Set<Promise<unknown>>();
  function track(eventName: string, event: unknown, job: Promise<string>) {
    const task = job.catch((error: unknown) => defaultReportError(eventName, event, error))
      .finally(() => pending.delete(task));
    pending.add(task);
  }
  const unsubscribeSubmitted = reportBus.subscribe(
    'report.submitted',
    (event: ReportSubmittedEvent) => {
      track('report.submitted', event, service.notifyReportSubmitted(event.reporterId));
    }
  );
  const unsubscribeReviewed = reportBus.subscribe(
    'report.reviewed',
    (event: ReportReviewedEvent) => {
      track('report.reviewed', event, service.notifyReportReviewed(event.reporterId, event.status));
    }
  );

  return async () => {
    unsubscribeSubmitted();
    unsubscribeReviewed();
    await Promise.allSettled(pending);
  };
}

let unregisterReportNotificationListener: (() => Promise<void>) | undefined;

export async function stopNotificationModule(): Promise<void> {
  const unsubscribe = unregisterReportNotificationListener;
  unregisterReportNotificationListener = undefined;
  await unsubscribe?.();
}

export function initializeNotificationModule(): void {
  if (unregisterReportNotificationListener) {
    return;
  }
  unregisterReportNotificationListener = registerReportNotificationListener();
}

import type { NotificationService } from '@/logic/notifications/notification-service';

/**
 * Resends pending notifications (plan T085, FR-020a, FR-028; constitution Principle IV): rejection,
 * revocation and accessibility-rejection emails until delivered, and queued security-code emails only
 * while their linked code is still valid (otherwise skipped and their body cleared). Uses
 * data-model.md Notification.status, Notification.nextAttemptAt, Notification.relatedCodeId and
 * Notification.body.
 */
export async function retryEmails(notifications: NotificationService): Promise<{ sent: number; skipped: number; stillPending: number }> {
  return notifications.retryPending();
}

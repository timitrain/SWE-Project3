import type { StaleAlertService, StaleCheckSummary } from '@/logic/freshness/stale-alert-service';

/** Scheduled job body: create at most one alert per stale period and queue the email (FR-022, FR-023). */
export function checkStaleData(service: StaleAlertService): Promise<StaleCheckSummary> {
  return service.checkAll();
}

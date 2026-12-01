import type { RefreshService, RefreshSummary } from '@/logic/catalog/refresh-service';

/** Nightly catalog refresh job body (FR-031). The summary tells the runner to retry sooner after a failure. */
export function refreshCatalog(service: RefreshService): Promise<RefreshSummary> {
  return service.run();
}

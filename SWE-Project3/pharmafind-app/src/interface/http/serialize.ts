import type { RequestDetails } from '@/logic/pharmacy/verification-service';

/** JSON shape of request details for the admin API (dates as ISO strings). */
export function serializeDetails(d: RequestDetails) {
  return {
    ...d,
    submittedAt: d.submittedAt.toISOString(),
    decidedAt: d.decidedAt ? d.decidedAt.toISOString() : null,
    history: d.history.map((h) => ({ ...h, submittedAt: h.submittedAt.toISOString(), decidedAt: h.decidedAt ? h.decidedAt.toISOString() : null })),
  };
}

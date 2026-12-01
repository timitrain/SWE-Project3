import { beforeEach, describe, expect, it } from 'vitest';
import { generatePharmacies, searchBody } from '../helpers/public';
import { seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const search = (term: string, accessibleOnly?: boolean, page?: number) => c.search.search(searchBody({ term, accessibleOnly, page }) as never);
const names = (r: Awaited<ReturnType<typeof search>>) => r.pharmacies.map((p) => p.name).sort();

describe('the wheelchair filter (US3, FR-021 to FR-023, SC-008)', () => {
  it('is off by default and then shows accessible, not accessible and unknown pharmacies', async () => {
    const r = await search('painease');
    expect(r.filter).toEqual({ accessibleOnly: false, hiddenUnknownAccessibility: 0 });
    expect(names(r)).toEqual(['Birch Lane Pharmacy', 'Main Street Pharmacy', 'Oak Avenue Drugs', 'Ridge Road Health']);
    expect(names(await search('painease', false))).toEqual(names(r));
  });

  it('on, only reviewed-accessible pharmacies appear; "no", unknown and never reviewed are left out', async () => {
    const r = await search('painease', true);
    expect(names(r)).toEqual(['Main Street Pharmacy', 'Ridge Road Health']);
    expect(r.pharmacies.every((p) => p.accessibility.state === 'yes')).toBe(true);
    expect(r.filter.accessibleOnly).toBe(true);
  });

  it('counts only the pharmacies hidden because their accessibility is not known (not those recorded "no")', async () => {
    const r = await search('painease', true);
    expect(r.filter.hiddenUnknownAccessibility).toBe(1); // Birch Lane (never reviewed); Oak is "no" and is not counted
    expect(r.notices.join(' ')).toMatch(/1 pharmacy was left out because their wheelchair accessibility is not known/);
    // nothing is said when nothing was hidden for that reason
    const none = await search('acidoff', true); // only Oak, recorded "no"
    expect(none.filter.hiddenUnknownAccessibility).toBe(0);
    expect(none.notices.join(' ')).not.toMatch(/left out/);
  });

  it('says so, and offers turning the filter off, when no accessible pharmacy has the item', async () => {
    const r = await search('acidoff', true);
    expect(r).toMatchObject({ outcome: 'none_accessible', pharmacies: [], totalPharmacies: 0 });
    expect(r.message).toMatch(/Turn the wheelchair filter off/);
    const unknownOnly = await search('cetirex', true); // only Birch Lane (unknown): hidden and counted
    expect(unknownOnly.outcome).toBe('none_accessible');
    expect(unknownOnly.filter.hiddenUnknownAccessibility).toBe(1);
    expect((await search('acidoff', false)).outcome).toBe('results');
  });

  it('a pending change is judged by the last reviewed value until an administrator approves it', async () => {
    expect(names(await search('painease', true))).toContain('Ridge Road Health'); // reviewed yes, change to "no" pending
    const ridge = await seededPharmacyByStaff(c, 'verifiedStaff4');
    const [req] = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ridge.id)).filter((x) => x.kind === 'accessibility_change' && x.status === 'pending');
    await c.db.unscoped.forActor('admin:t').decide({
      requestId: req!.id, expectedRequestVersion: req!.version, requestPatch: { status: 'approved', decidedAt: c.clock.now(), decidedBy: 'admin:t' },
      pharmacyPatch: { accessibilityReviewed: 'no', accessibilityPendingReview: null }, auditAction: 'approve_accessibility',
    });
    expect(names(await search('painease', true))).toEqual(['Main Street Pharmacy']);
    expect(names(await search('painease', false))).toContain('Ridge Road Health'); // shown, as "not accessible"
  });

  it('paging works with the filter on, and toggling needs no new term', async () => {
    await generatePharmacies(c, 90, 40); // a third of them reviewed accessible
    const p1 = await search('painease', true, 1);
    const p2 = await search('painease', true, 2);
    expect(p1.totalPharmacies).toBe(32);
    expect(p1.pharmacies).toHaveLength(20);
    expect(p2.pharmacies).toHaveLength(12);
    expect([...p1.pharmacies, ...p2.pharmacies].every((p) => p.accessibility.state === 'yes')).toBe(true);
    const off = await search('painease', false);
    expect(off.totalPharmacies).toBeGreaterThan(p1.totalPharmacies);
    expect(off.filter.hiddenUnknownAccessibility).toBe(0);
  });
});

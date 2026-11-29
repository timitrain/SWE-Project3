import type { Metadata } from 'next';
import { PublicPharmacyList } from '@/presentation/forms/PublicPharmacyList';

export const metadata: Metadata = { title: 'Verified pharmacies' };

/**
 * INTERIM page: it only exists so "only verified pharmacies are visible to consumers" can be tested before
 * search exists (plan T095). Feature 003 (consumer search) MUST remove this page rather than build a second one.
 */
export default function VerifiedPharmaciesPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Verified pharmacies</h1>
      <p className="mb-4">These pharmacies have been checked by an administrator. No account is needed to see this list.</p>
      <PublicPharmacyList />
    </>
  );
}

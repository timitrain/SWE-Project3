import type { Metadata } from 'next';
import { PharmacyStatus } from '@/presentation/forms/PharmacyStatus';

export const metadata: Metadata = { title: 'My pharmacy' };

export default function MyPharmacyPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">My pharmacy</h1>
      <PharmacyStatus />
    </>
  );
}

import type { Metadata } from 'next';
import { EditPharmacyScreen } from '@/presentation/forms/EditPharmacyForm';

export const metadata: Metadata = { title: 'Edit your pharmacy' };

export default function EditPharmacyPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Edit your pharmacy</h1>
      <EditPharmacyScreen />
    </>
  );
}

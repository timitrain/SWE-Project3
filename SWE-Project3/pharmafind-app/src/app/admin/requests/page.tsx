import type { Metadata } from 'next';
import { AdminRequestList } from '@/presentation/forms/AdminRequestList';

export const metadata: Metadata = { title: 'Verification requests' };

export default function AdminRequestsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Verification requests</h1>
      <AdminRequestList />
    </>
  );
}

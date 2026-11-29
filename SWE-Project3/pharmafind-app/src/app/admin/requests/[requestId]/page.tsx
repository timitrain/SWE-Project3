import type { Metadata } from 'next';
import { AdminRequestDetail } from '@/presentation/forms/AdminRequestDetail';

export const metadata: Metadata = { title: 'Review request' };

export default async function AdminRequestPage({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Review request</h1>
      <AdminRequestDetail requestId={requestId} />
    </>
  );
}

import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { FeedSetupScreen } from '@/presentation/forms/FeedSetup';

export const metadata: Metadata = { title: 'Automatic feed' };

export default function FeedPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Automatic feed</h1>
      <DataNav />
      <FeedSetupScreen />
    </>
  );
}

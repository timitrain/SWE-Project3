import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { PreviewScreen } from '@/presentation/forms/Preview';

export const metadata: Metadata = { title: 'Consumer preview' };

export default function PreviewPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Consumer preview</h1>
      <DataNav />
      <p className="mb-4">This is how your listings look to people searching for medicine.</p>
      <PreviewScreen />
    </>
  );
}

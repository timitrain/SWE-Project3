import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { ImportUploadScreen } from '@/presentation/forms/ImportUpload';

export const metadata: Metadata = { title: 'CSV upload' };

export default function ImportsPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">CSV upload</h1>
      <DataNav />
      <ImportUploadScreen />
    </>
  );
}

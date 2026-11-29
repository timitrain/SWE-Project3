import type { Metadata } from 'next';
import { ResubmitScreen } from '@/presentation/forms/ResubmitForm';

export const metadata: Metadata = { title: 'Resubmit your pharmacy' };

export default function ResubmitPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Correct details and resubmit</h1>
      <p className="mb-4">Fix what the administrator pointed out and upload your license document again. An administrator will review it.</p>
      <ResubmitScreen />
    </>
  );
}

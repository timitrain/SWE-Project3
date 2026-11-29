import type { Metadata } from 'next';
import { ConfirmEmailForm } from '@/presentation/forms/ConfirmEmailForm';

export const metadata: Metadata = { title: 'Confirm your email' };

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Confirm your email</h1>
      <ConfirmEmailForm initialEmail={sp.email ?? ''} />
    </>
  );
}

import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/presentation/forms/ResetPasswordForm';

export const metadata: Metadata = { title: 'Set a new password' };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Set a new password</h1>
      <ResetPasswordForm initialEmail={sp.email ?? ''} />
    </>
  );
}

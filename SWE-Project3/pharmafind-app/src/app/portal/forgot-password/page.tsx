import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/presentation/forms/ForgotPasswordForm';

export const metadata: Metadata = { title: 'Reset your password' };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Reset your password</h1>
      <ForgotPasswordForm />
    </>
  );
}

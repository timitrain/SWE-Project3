import type { Metadata } from 'next';
import { LoginForm } from '@/presentation/forms/LoginForm';

export const metadata: Metadata = { title: 'Administrator log in' };

export default function AdminLoginPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Administrator log in</h1>
      <LoginForm audience="admin" />
    </>
  );
}

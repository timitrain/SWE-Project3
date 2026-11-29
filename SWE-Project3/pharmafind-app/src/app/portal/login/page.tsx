import type { Metadata } from 'next';
import { LoginForm } from '@/presentation/forms/LoginForm';

export const metadata: Metadata = { title: 'Pharmacy staff log in' };

export default function StaffLoginPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Pharmacy staff log in</h1>
      <LoginForm audience="staff" />
    </>
  );
}

import type { Metadata } from 'next';
import { SignupForm } from '@/presentation/forms/SignupForm';

export const metadata: Metadata = { title: 'Create a pharmacy staff account' };

export default function SignupPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Create a pharmacy staff account</h1>
      <SignupForm />
    </>
  );
}

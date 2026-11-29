import type { Metadata } from 'next';
import { RegistrationForm } from '@/presentation/forms/RegistrationForm';

export const metadata: Metadata = { title: 'Register your pharmacy' };

export default function RegisterPharmacyPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Register your pharmacy</h1>
      <p className="mb-4">
        Give your pharmacy&apos;s details and upload your license document. An administrator will review it. Your pharmacy is not shown to
        consumers until it is verified.
      </p>
      <RegistrationForm />
    </>
  );
}

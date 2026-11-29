import type { Metadata } from 'next';
import { CorrectAddressScreen } from '@/presentation/forms/CorrectAddressForm';

export const metadata: Metadata = { title: 'Correct your address' };

export default function CorrectAddressPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Correct your address</h1>
      <p className="mb-4">We could not confirm your pharmacy&apos;s address. Correct it here; nothing else can be changed while your request waits for review.</p>
      <CorrectAddressScreen />
    </>
  );
}

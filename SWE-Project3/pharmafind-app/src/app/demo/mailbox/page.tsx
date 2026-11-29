import type { Metadata } from 'next';
import { DemoMailbox } from '@/presentation/forms/DemoMailbox';

export const metadata: Metadata = { title: 'Demo mailbox' };

export default function MailboxPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Demo mailbox</h1>
      <p className="mb-4">Emails sent by this demo. In a real deployment these would arrive in an inbox.</p>
      <DemoMailbox />
    </>
  );
}

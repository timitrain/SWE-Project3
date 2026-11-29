import type { Metadata } from 'next';
import Link from 'next/link';
import { DemoControls } from '@/presentation/forms/DemoControls';

export const metadata: Metadata = { title: 'Demo controls' };

export default function DemoPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Demo controls</h1>
      <p className="mb-4">
        This demo uses simulated outside systems. Use these controls to move time forward, switch a simulated system off, run background
        jobs, or reset the data. Emails (including security codes) appear in the <Link href="/demo/mailbox">demo mailbox</Link>.
      </p>
      <DemoControls />
    </>
  );
}

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'You are offline' };

export default function OfflinePage() {
  return (
    <>
      <h1 className="mb-3 text-2xl font-bold">You are offline</h1>
      <p>
        Pharmafind needs an internet connection to show pharmacy information. No saved information is shown while you are offline.
        Reconnect and try again.
      </p>
    </>
  );
}

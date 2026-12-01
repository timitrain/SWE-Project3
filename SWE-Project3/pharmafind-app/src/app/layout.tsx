import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';
import { Disclaimer } from '@/presentation/components/Disclaimer';
import { ServiceWorkerRegister } from '@/presentation/components/ServiceWorkerRegister';
import { SessionNav } from '@/presentation/components/SessionNav';

export const metadata: Metadata = {
  title: { default: 'Pharmafind', template: '%s | Pharmafind' },
  description: 'Find medicine in stock at verified pharmacies near you. Demo app: search, compare, pharmacy accounts and stock management.',
  applicationName: 'Pharmafind',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/icon-192.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1d4ed8',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <header className="border-b border-pf-border bg-pf-surface">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="text-xl font-bold no-underline">
              Pharmafind
            </Link>
            <SessionNav />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-6">
          {children}
        </main>
        <footer className="mx-auto max-w-4xl px-4 pb-8">
          <Disclaimer />
          <p className="mt-3 text-sm text-pf-muted">Demo application: all data and external systems are simulated.</p>
        </footer>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

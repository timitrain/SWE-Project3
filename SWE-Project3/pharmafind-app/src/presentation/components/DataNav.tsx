'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Navigation for the pharmacy data screens (feature 002). The current page is marked in text ("current
 * page"), not by colour alone (constitution Principle VII).
 */
const ITEMS = [
  { href: '/portal/pharmacy/data', label: 'Dashboard' },
  { href: '/portal/pharmacy/listings', label: 'Listings' },
  { href: '/portal/pharmacy/imports', label: 'CSV upload' },
  { href: '/portal/pharmacy/feed', label: 'Automatic feed' },
  { href: '/portal/pharmacy/preview', label: 'Preview' },
  { href: '/portal/pharmacy/catalog', label: 'Catalog' },
] as const;

export function DataNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Pharmacy data" className="mb-4 flex flex-wrap gap-x-4 gap-y-2" data-testid="data-nav">
      {ITEMS.map((i) => {
        const current = pathname === i.href;
        return (
          <Link key={i.href} href={i.href} aria-current={current ? 'page' : undefined} className={current ? 'font-bold underline' : undefined}>
            {i.label}
            {current ? <span className="sr-only"> (current page)</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

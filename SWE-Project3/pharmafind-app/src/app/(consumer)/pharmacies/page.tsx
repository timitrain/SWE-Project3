import type { Metadata } from 'next';
import { SearchApp } from '@/presentation/search/SearchApp';

export const metadata: Metadata = { title: 'Find medicine' };

/**
 * The consumer search screen (feature 003). It replaces the interim verified-pharmacy list of feature 001; there is
 * no second page. Everything the visitor does happens in this one page so their location never enters a URL.
 */
export default function FindMedicinePage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Find medicine</h1>
      <SearchApp />
    </>
  );
}

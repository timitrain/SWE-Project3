import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { CatalogSearch } from '@/presentation/forms/CatalogSearch';

export const metadata: Metadata = { title: 'Product catalog' };

export default function CatalogPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Product catalog</h1>
      <DataNav />
      <p className="mb-4">Find a product&apos;s catalog ID for manual entry and CSV files. Catalog products are read-only: they come from the drug reference and are refreshed every night.</p>
      <CatalogSearch />
    </>
  );
}

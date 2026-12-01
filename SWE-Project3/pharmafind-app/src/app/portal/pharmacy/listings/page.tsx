import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { ListingEditorScreen } from '@/presentation/forms/ListingEditor';

export const metadata: Metadata = { title: 'Listings: stock and price' };

export default function ListingsPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Listings: stock and price</h1>
      <DataNav />
      <ListingEditorScreen />
    </>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { SelectField, TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { OwnPharmacyGate } from '../ownPharmacy';
import { useApiForm } from '../useApiForm';
import type { CatalogProductView } from './CatalogSearch';

interface ListingView {
  catalogId: string;
  stock: number;
  price: string;
  product: CatalogProductView;
  discontinuedNotice: string | null;
  updatedAt: string;
}

interface ListingsResponse {
  listings: ListingView[];
  feedEnabled: boolean;
}

const presentation = (p: CatalogProductView) => `${p.dosageForm}, ${p.strength}, ${p.packSize}`;

/** Manual listing editor (US1). Saves one product at a time; the server validates and says what is wrong. */
function Editor() {
  const [data, setData] = useState<ListingsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CatalogProductView[]>([]);
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<CatalogProductView | null>(null);
  const [stock, setStock] = useState('');
  const [price, setPrice] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const form = useApiForm();

  const load = useCallback(async () => {
    try {
      setData(await api<ListingsResponse>('/api/pharmacy/listings'));
    } catch {
      setLoadError('Your listings could not be loaded. Please try again.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<ListingsResponse>('/api/pharmacy/listings')
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setLoadError('Your listings could not be loaded. Please try again.'));
    return () => {
      cancelled = true;
    };
  }, []);

  async function search() {
    await form.run(async () => {
      const p = new URLSearchParams();
      if (q.trim()) p.set('q', q.trim());
      const page = await api<{ items: CatalogProductView[] }>(`/api/catalog?${p.toString()}`);
      setResults(page.items);
      setSearched(true);
    });
  }

  function choose(catalogId: string) {
    const p = results.find((r) => r.catalogId === catalogId) ?? data?.listings.find((l) => l.catalogId === catalogId)?.product ?? null;
    setSelected(p);
    setSaved(null);
  }

  function edit(l: ListingView) {
    setSelected(l.product);
    setResults((prev) => (prev.some((r) => r.catalogId === l.catalogId) ? prev : [l.product, ...prev]));
    setStock(String(l.stock));
    setPrice(l.price);
    setSaved(null);
    document.getElementById('stock')?.focus();
  }

  async function save() {
    if (!selected) {
      form.setMessage('Choose a product first: search the catalog, then pick it from the list.');
      return;
    }
    await form.run(async () => {
      const r = await api<{ listing: ListingView; changed: boolean; lastSuccessfulUpdate: string | null }>(`/api/pharmacy/listings/${selected.catalogId}`, {
        method: 'PUT',
        json: { stock, price },
      });
      setSaved(
        r.changed
          ? `Saved ${r.listing.product.brandName} ${presentation(r.listing.product)}: stock ${r.listing.stock}, price $${r.listing.price}.`
          : `No change: ${r.listing.product.brandName} already had stock ${r.listing.stock} and price $${r.listing.price}. This does not count as an update.`,
      );
      await load();
    });
  }

  if (loadError) return <Notice tone="error">{loadError}</Notice>;
  if (!data) return <p>Loading your listings…</p>;

  return (
    <div>
      {data.feedEnabled ? (
        <div className="mb-4" data-testid="feed-warning">
          <Notice tone="warning">
            <strong>Your automatic feed is on.</strong> Manual changes to products that your feed reports will be replaced at the next feed pull. Products your feed does not report are not affected.
          </Notice>
        </div>
      ) : null}
      <ErrorSummary items={form.summary} />
      <section aria-labelledby="edit-h" className="pf-card mb-6">
        <h2 id="edit-h" className="mb-2 text-lg font-bold">
          Add or change a listing
        </h2>
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1">
            <TextField
              id="listing-search"
              label="Find a product in the catalog"
              hint="Brand name, generic name or catalog ID."
              value={q}
              maxLength={120}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void search();
                }
              }}
            />
          </div>
          <button type="button" className="pf-btn pf-btn-secondary mb-4" onClick={() => void search()} disabled={form.busy}>
            Search catalog
          </button>
        </div>
        {searched && results.length === 0 ? <Notice>No products match. Try another name.</Notice> : null}
        {results.length > 0 ? (
          <SelectField id="catalogId" label="Product" required value={selected?.catalogId ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a product…</option>
            {results.map((p) => (
              <option key={p.catalogId} value={p.catalogId}>
                {p.catalogId}: {p.brandName} ({p.genericName}), {presentation(p)}, {p.prescriptionOnly ? 'prescription only' : 'over the counter'}
                {p.status === 'discontinued' ? ', discontinued' : ''}
              </option>
            ))}
          </SelectField>
        ) : null}
        {selected ? (
          <p className="mb-3" data-testid="selected-product">
            Selected: <strong>{selected.brandName}</strong> ({selected.genericName}), {presentation(selected)}, {selected.prescriptionOnly ? 'prescription only' : 'over the counter'}.
          </p>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
        >
          <TextField id="stock" label="Stock (whole number, 0 means out of stock)" inputMode="numeric" required value={stock} error={form.fields.stock} onChange={(e) => setStock(e.target.value)} />
          <TextField
            id="price"
            label="Price in US dollars"
            hint="For example 12.50. At most two decimals, digits and one dot only."
            inputMode="decimal"
            required
            value={price}
            error={form.fields.price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <button type="submit" className="pf-btn" disabled={form.busy}>
            Save listing
          </button>
        </form>
        <div aria-live="polite" role="status" className="mt-3 min-h-6" data-testid="save-status">
          {saved ? <Notice tone="success">{saved}</Notice> : null}
        </div>
      </section>

      <h2 className="mb-2 text-lg font-bold">Your listings</h2>
      {data.listings.length === 0 ? (
        <Notice>You have no listings yet. Search the catalog above and add your first product.</Notice>
      ) : (
        <div className="relative overflow-x-auto" role="region" aria-label="Your listings table" tabIndex={0}>
          <table className="pf-table" data-testid="listing-table">
            <caption className="mb-2 text-left font-semibold">Your listings (stock and price)</caption>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Presentation</th>
                <th scope="col">Prescription</th>
                <th scope="col">Stock</th>
                <th scope="col">Price</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.listings.map((l) => (
                <tr key={l.catalogId}>
                  <th scope="row">
                    {l.product.brandName} ({l.product.genericName}) <span className="font-normal">{l.catalogId}</span>
                    {l.discontinuedNotice ? <div className="font-normal">Discontinued: {l.discontinuedNotice}</div> : null}
                  </th>
                  <td>{presentation(l.product)}</td>
                  <td>{l.product.prescriptionOnly ? 'Prescription only' : 'Over the counter'}</td>
                  <td>{l.stock === 0 ? '0 (out of stock)' : l.stock}</td>
                  <td>${l.price}</td>
                  <td>
                    <button type="button" className="pf-btn pf-btn-secondary" onClick={() => edit(l)}>
                      Edit
                      <span className="sr-only">
                        {' '}
                        {l.product.brandName} {l.catalogId}
                      </span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ListingEditorScreen() {
  return <OwnPharmacyGate>{() => <Editor />}</OwnPharmacyGate>;
}

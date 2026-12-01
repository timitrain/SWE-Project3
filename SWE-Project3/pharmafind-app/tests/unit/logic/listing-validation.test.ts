import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '@/data/db/entities';
import { validateListing, validatePrice, validateStock } from '@/logic/listings/listing-validation';

const product = (status: 'active' | 'discontinued' = 'active'): CatalogProduct => ({
  catalogId: 'PF-000101',
  brandName: 'Painease',
  genericName: 'ibuprofen',
  dosageForm: 'tablet',
  strength: '200 mg',
  packSize: '24 tablets',
  prescriptionOnly: false,
  generalInfo: 'info',
  status,
  refreshedAt: new Date(),
});

describe('listing validation (shared by manual save and Feed Import)', () => {
  it('accepts valid stock and price for an active product', () => {
    expect(validateListing({ stock: '12', price: '12.50' }, product(), { existingListing: false })).toEqual({ ok: true, stock: 12, priceCents: 1250 });
  });

  it.each(['-1', '1.5', 'abc', '', '01'])('rejects stock %j and names the stock field', (stock) => {
    const r = validateListing({ stock, price: '1.00' }, product(), { existingListing: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failures.map((f) => f.field)).toContain('stock');
  });

  it.each(['0', '-2', '3.999', '$5', '1,000.00', 'free', ''])('rejects price %j and names the price field', (price) => {
    const r = validateListing({ stock: '1', price }, product(), { existingListing: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failures.map((f) => f.field)).toContain('price');
  });

  it('reports every problem at once', () => {
    const r = validateListing({ stock: 'x', price: '0' }, null, { existingListing: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failures.map((f) => f.field).sort()).toEqual(['catalog_id', 'price', 'stock']);
  });

  it('refuses an unknown product', () => {
    const r = validateListing({ stock: '1', price: '1.00' }, undefined, { existingListing: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failures[0]?.code).toBe('unknown_product');
  });

  it('refuses a discontinued product, except stock 0 on an existing listing (price still validated)', () => {
    const d = product('discontinued');
    const refused = validateListing({ stock: '5', price: '1.00' }, d, { existingListing: true });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.failures[0]?.code).toBe('discontinued_product');
    expect(validateListing({ stock: '0', price: '1.00' }, d, { existingListing: false }).ok).toBe(false);
    expect(validateListing({ stock: '0', price: '1.00' }, d, { existingListing: true })).toEqual({ ok: true, stock: 0, priceCents: 100 });
    expect(validateListing({ stock: '0', price: '0' }, d, { existingListing: true }).ok).toBe(false);
  });

  it('messages are plain text naming the problem', () => {
    const s = validateStock('1.5');
    const p = validatePrice('3.999');
    expect(!s.ok && s.failure.reason).toMatch(/whole number/);
    expect(!p.ok && p.failure.reason).toMatch(/two decimals/);
  });
});

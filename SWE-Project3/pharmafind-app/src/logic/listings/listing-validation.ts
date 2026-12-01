import type { CatalogProduct } from '@/data/db/entities';
import { formatPrice, MAX_PRICE_CENTS, MAX_STOCK, parsePrice, parseStock } from '@/shared/money';

/**
 * The one shared validator for a listing's stock, price and product, used by manual saves (US1) and by
 * Feed Import row checks (US2) so there is a single definition (research R-09). Cites data-model.md
 * Listing.stock, Listing.priceCents, CatalogProduct.status. Messages name the field at fault.
 */
export type FieldFailure =
  | { field: 'stock'; code: 'bad_stock'; reason: string }
  | { field: 'price'; code: 'bad_price'; reason: string }
  | { field: 'catalog_id'; code: 'unknown_product' | 'discontinued_product'; reason: string };

export function validateStock(text: string): { ok: true; value: number } | { ok: false; failure: FieldFailure } {
  const r = parseStock(text);
  if (r.ok) return r;
  const reason =
    r.reason === 'too_large'
      ? `Stock must be a whole number from 0 to ${MAX_STOCK}.`
      : 'Stock must be a whole number of 0 or more, with digits only (no signs, decimals, spaces or separators).';
  return { ok: false, failure: { field: 'stock', code: 'bad_stock', reason } };
}

export function validatePrice(text: string): { ok: true; value: number } | { ok: false; failure: FieldFailure } {
  const r = parsePrice(text);
  if (r.ok) return r;
  const reason =
    r.reason === 'not_positive'
      ? 'Price must be greater than 0.'
      : r.reason === 'too_large'
        ? `Price must be at most ${formatPrice(MAX_PRICE_CENTS)}.`
        : 'Price must be a number greater than 0 with at most two decimals, digits and one dot only (no currency symbol, separator, sign or spaces).';
  return { ok: false, failure: { field: 'price', code: 'bad_price', reason } };
}

export function validateProduct(
  product: CatalogProduct | null | undefined,
  opts: { allowDiscontinued?: boolean } = {},
): { ok: true } | { ok: false; failure: FieldFailure } {
  if (!product) return { ok: false, failure: { field: 'catalog_id', code: 'unknown_product', reason: 'That catalog ID is not in the Pharmafind catalog.' } };
  if (product.status === 'discontinued' && !opts.allowDiscontinued) {
    return { ok: false, failure: { field: 'catalog_id', code: 'discontinued_product', reason: 'That product is discontinued and can no longer be listed or changed.' } };
  }
  return { ok: true };
}

export interface ListingInputText {
  stock: string;
  price: string;
}

/**
 * Validates stock, price and product together. `existingListing` allows the one exception: setting stock
 * to 0 on an existing listing of a discontinued product (the price is still validated).
 */
export function validateListing(
  input: ListingInputText,
  product: CatalogProduct | null | undefined,
  opts: { existingListing: boolean },
): { ok: true; stock: number; priceCents: number } | { ok: false; failures: FieldFailure[] } {
  const failures: FieldFailure[] = [];
  const stock = validateStock(input.stock);
  const price = validatePrice(input.price);
  if (!stock.ok) failures.push(stock.failure);
  if (!price.ok) failures.push(price.failure);
  const removing = opts.existingListing && stock.ok && stock.value === 0;
  const prod = validateProduct(product, { allowDiscontinued: removing });
  if (!prod.ok) failures.push(prod.failure);
  if (failures.length > 0 || !stock.ok || !price.ok) return { ok: false, failures };
  return { ok: true, stock: stock.value, priceCents: price.value };
}

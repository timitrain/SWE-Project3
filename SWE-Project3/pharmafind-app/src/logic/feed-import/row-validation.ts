import type { CatalogProduct, RowRejection } from '@/data/db/entities';
import { validatePrice, validateProduct, validateStock } from '@/logic/listings/listing-validation';
import type { ColumnIndex, CsvRow } from './csv-format';

/**
 * Per-row checks of a conforming file (FR-006, FR-007). A bad row is rejected whole and never corrected:
 * one reason per rejected row naming its row number and column. Reuses the shared listing validator so a
 * manual save and an import cannot disagree. Cites data-model.md Import.rejections, Listing.stock,
 * Listing.priceCents, CatalogProduct.status.
 */
export interface AcceptedRow {
  row: number;
  catalogId: string;
  stock: number;
  priceCents: number;
}

export interface RowCheckResult {
  accepted: AcceptedRow[];
  rejections: RowRejection[];
}

const ID_SHAPE = /^PF-[0-9]{6}$/;

export function checkRows(rows: CsvRow[], columns: ColumnIndex, columnCount: number, catalog: Map<string, CatalogProduct>): RowCheckResult {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const id = r.cells.length === columnCount ? r.cells[columns.catalog_id] : undefined;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const accepted: AcceptedRow[] = [];
  const rejections: RowRejection[] = [];

  for (const r of rows) {
    const bad = (field: string, code: RowRejection['code'], reason: string) => rejections.push({ row: r.row, field, code, reason: `Row ${r.row}, ${field}: ${reason}` });
    if (r.cells.length !== columnCount) {
      bad('row', 'column_count', `expected ${columnCount} values separated by commas but found ${r.cells.length}. Values cannot contain commas or quotes.`);
      continue;
    }
    const idText = r.cells[columns.catalog_id] ?? '';
    const stockText = r.cells[columns.stock] ?? '';
    const priceText = r.cells[columns.price] ?? '';
    if (idText === '') {
      bad('catalog_id', 'missing_field', 'a value is required.');
      continue;
    }
    if (stockText === '') {
      bad('stock', 'missing_field', 'a value is required.');
      continue;
    }
    if (priceText === '') {
      bad('price', 'missing_field', 'a value is required.');
      continue;
    }
    if (!ID_SHAPE.test(idText)) {
      bad('catalog_id', 'bad_catalog_id', `"${idText}" is not a catalog ID. It looks like PF-000123.`);
      continue;
    }
    if ((counts.get(idText) ?? 0) > 1) {
      bad('catalog_id', 'duplicate_in_file', `${idText} appears more than once in the file, so every row for it is rejected.`);
      continue;
    }
    const product = validateProduct(catalog.get(idText));
    if (!product.ok) {
      bad('catalog_id', product.failure.code as 'unknown_product' | 'discontinued_product', `${idText}: ${product.failure.reason}`);
      continue;
    }
    const stock = validateStock(stockText);
    if (!stock.ok) {
      bad('stock', 'bad_stock', stock.failure.reason);
      continue;
    }
    const price = validatePrice(priceText);
    if (!price.ok) {
      bad('price', 'bad_price', price.failure.reason);
      continue;
    }
    accepted.push({ row: r.row, catalogId: idText, stock: stock.value, priceCents: price.value });
  }
  return { accepted, rejections };
}

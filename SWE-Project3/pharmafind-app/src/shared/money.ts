/**
 * Exact US-dollar prices and stock counts (constitution Principle V, research R-03). Prices are integer
 * cents, parsed from a strict decimal string and printed with exactly two decimals. There is no
 * floating-point arithmetic, rounding or truncation anywhere in this file: input that does not match
 * the patterns is rejected, never corrected.
 *
 * Cites data-model.md Listing.stock (whole number 0 to 1,000,000) and Listing.priceCents
 * (0.01 to 99,999.99, one or two decimals).
 */
export const MAX_STOCK = 1_000_000;
export const MAX_PRICE_CENTS = 9_999_999;

const PRICE_PATTERN = /^(0|[1-9][0-9]{0,4})(?:\.([0-9]{1,2}))?$/;
const STOCK_PATTERN = /^(0|[1-9][0-9]{0,6})$/;

export type MoneyFailure = 'format' | 'not_positive' | 'too_large';

export type ParsedValue = { ok: true; value: number } | { ok: false; reason: MoneyFailure };

/** Parses a decimal price string to integer cents. `5` => 500, `0.10` => 10, `19.99` => 1999. */
export function parsePrice(text: string): ParsedValue {
  const m = PRICE_PATTERN.exec(text);
  if (!m) return { ok: false, reason: 'format' };
  const whole = m[1] ?? '0';
  const frac = (m[2] ?? '').padEnd(2, '0');
  const cents = Number.parseInt(whole, 10) * 100 + Number.parseInt(frac === '' ? '0' : frac, 10);
  if (cents <= 0) return { ok: false, reason: 'not_positive' };
  if (cents > MAX_PRICE_CENTS) return { ok: false, reason: 'too_large' };
  return { ok: true, value: cents };
}

/** Prints integer cents with exactly two decimals: 1250 => "12.50". */
export function formatPrice(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents - whole * 100;
  return `${whole}.${rest < 10 ? '0' : ''}${rest}`;
}

/** Parses a whole-number stock count (0 to 1,000,000). */
export function parseStock(text: string): ParsedValue {
  if (!STOCK_PATTERN.test(text)) return { ok: false, reason: 'format' };
  const n = Number.parseInt(text, 10);
  if (n > MAX_STOCK) return { ok: false, reason: 'too_large' };
  return { ok: true, value: n };
}

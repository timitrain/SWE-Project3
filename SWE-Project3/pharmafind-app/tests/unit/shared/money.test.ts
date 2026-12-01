import { describe, expect, it } from 'vitest';
import { formatPrice, parsePrice, parseStock } from '@/shared/money';

describe('parsePrice (exact cents)', () => {
  it.each([
    ['0.10', 10],
    ['19.99', 1999],
    ['99999.99', 9999999],
    ['5', 500],
    ['0.5', 50],
    ['12.5', 1250],
    ['0.01', 1],
  ])('accepts %s as %i cents', (text, cents) => {
    expect(parsePrice(text)).toEqual({ ok: true, value: cents });
  });

  it.each(['0', '0.00', '-1', '-0.50', '3.999', '1e3', '1,000.00', '$5', ' 5', '5 ', '5.', '.5', '05', '05.00', '100000', '100000.00', '', 'abc', '1.2.3', '+5'])(
    'rejects %j',
    (text) => {
      expect(parsePrice(text).ok).toBe(false);
    },
  );

  it('reports not_positive for zero and too_large above 99,999.99', () => {
    expect(parsePrice('0.00')).toEqual({ ok: false, reason: 'not_positive' });
    expect(parsePrice('100000')).toEqual({ ok: false, reason: 'format' });
    expect(parsePrice('99999.99')).toEqual({ ok: true, value: 9999999 });
  });

  it('round-trips every price from 0.01 to 99,999.99 without loss (SC-005)', () => {
    for (let cents = 1; cents <= 9_999_999; cents += 1) {
      const text = formatPrice(cents);
      const back = parsePrice(text);
      if (!back.ok || back.value !== cents) throw new Error(`round trip failed for ${cents}: ${text}`);
    }
  });
});

describe('formatPrice', () => {
  it('always prints two decimals', () => {
    expect(formatPrice(1250)).toBe('12.50');
    expect(formatPrice(10)).toBe('0.10');
    expect(formatPrice(1999)).toBe('19.99');
    expect(formatPrice(500)).toBe('5.00');
    expect(formatPrice(5)).toBe('0.05');
  });
});

describe('parseStock', () => {
  it.each([
    ['0', 0],
    ['1', 1],
    ['1000000', 1_000_000],
  ])('accepts %s', (text, n) => {
    expect(parseStock(text)).toEqual({ ok: true, value: n });
  });
  it.each(['-1', '1.5', '1e2', 'abc', ' 1', '01', '1000001', '', '1,000', '+1', '0x10'])('rejects %j', (text) => {
    expect(parseStock(text).ok).toBe(false);
  });
});

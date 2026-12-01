/**
 * Demo POS feed addresses (research R-07). Each returns text in Pharmafind's standard CSV format built
 * for the connecting pharmacy; there is no parser or mapping here.
 */
export const FEED_ADDRESS_PREFIX = 'https://pos.demo/feeds/';

export type FeedBehaviour = 'good' | 'bad-rows' | 'wrong-header' | 'refuses' | 'silent';

export const FEED_BEHAVIOURS: Record<string, FeedBehaviour> = {
  lakeside: 'good',
  harbor: 'good',
  'bad-rows': 'bad-rows',
  'wrong-format': 'wrong-header',
  'refuses-key': 'refuses',
  'never-answers': 'silent',
};

/** Rows a good feed reports: [catalogId, stock, price]. Stock and price are exact strings. */
export const FEED_GOOD_ROWS: Array<[string, string, string]> = [
  ['PF-000101', '40', '4.99'],
  ['PF-000104', '25', '3.50'],
  ['PF-000107', '18', '6.25'],
  ['PF-000111', '12', '9.99'],
  ['PF-000201', '30', '14.00'],
  ['PF-000205', '22', '11.75'],
];

/** A feed with some bad rows: bad price, negative stock, unknown product, duplicate. */
export const FEED_BAD_ROWS: Array<[string, string, string]> = [
  ['PF-000101', '10', '4.99'],
  ['PF-000104', '5', '3.999'],
  ['PF-000107', '-2', '6.25'],
  ['PF-999999', '8', '2.00'],
  ['PF-000111', '3', '9.99'],
  ['PF-000111', '4', '9.99'],
];

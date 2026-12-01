import { z } from 'zod';

/**
 * Request-shape checks for the manual save (L2). Stock and price travel as text so nothing passes through a
 * floating-point number (constitution Principle V); the business rules (patterns, bounds, catalog) are L3.
 * Cites data-model.md Listing.stock and Listing.priceCents.
 */
export const listingSaveSchema = z
  .object({
    stock: z.string({ error: 'Stock must be sent as text of digits, for example "12".' }),
    price: z.string({ error: 'Price must be sent as text, for example "12.50", never as a JSON number.' }),
  })
  .strict();

export type ListingSaveBody = z.infer<typeof listingSaveSchema>;

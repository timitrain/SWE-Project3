import { z } from 'zod';

/**
 * Request shapes for the public consumer routes (feature 003). Request-shape checks only: the business rules
 * (term rules, compare rules, verified-only) live in L3. Every object is strict, so unknown fields are refused.
 * Cites data-model.md SearchRequest.term, SearchRequest.origin, SearchRequest.accessibleOnly, SearchRequest.page.
 */
const text = (message: string) => ({ error: message });

export const addressSchema = z
  .object({
    line1: z.string(text('Enter the street address.')).trim().min(1, 'Enter the street address.').max(120, 'The street address is too long (at most 120 characters).'),
    city: z.string(text('Enter the city.')).trim().min(1, 'Enter the city.').max(80, 'The city is too long (at most 80 characters).'),
    state: z.string(text('Enter the state as two letters.')).trim().regex(/^[A-Za-z]{2}$/, 'Enter the state as two letters, for example TX.'),
    postalCode: z.string(text('Enter the ZIP code.')).trim().regex(/^[0-9]{5}(-[0-9]{4})?$/, 'Enter the ZIP code as 5 digits, for example 75001.'),
  })
  .strict();

export const coordsSchema = z
  .object({
    kind: z.literal('coords'),
    lat: z.number(text('Latitude must be a number.')).min(-90, 'Latitude must be between -90 and 90.').max(90, 'Latitude must be between -90 and 90.'),
    lng: z.number(text('Longitude must be a number.')).min(-180, 'Longitude must be between -180 and 180.').max(180, 'Longitude must be between -180 and 180.'),
  })
  .strict();

export const originSchema = z.discriminatedUnion('kind', [coordsSchema, z.object({ kind: z.literal('address'), address: addressSchema }).strict()], {
  error: 'Choose a location: your current location or a typed address.',
});

const termField = z.string(text('Enter the name of a medicine.')).max(400, 'The search is too long.');

export const searchSchema = z
  .object({
    term: termField,
    origin: originSchema.optional(),
    accessibleOnly: z.boolean(text('The wheelchair filter must be true or false.')).optional(),
    page: z.number(text('The page must be a whole number.')).int('The page must be a whole number.').min(1, 'The page must be 1 or more.').max(1000, 'The page number is too large.').optional(),
  })
  .strict();

const pharmacyId = z.string(text('The pharmacy is missing.')).min(1, 'The pharmacy is missing.').max(80, 'The pharmacy ID is too long.');
const catalogId = z.string(text('The product is missing.')).regex(/^PF-[0-9]{6}$/, 'The catalog ID is not valid. It looks like PF-000123.');

export const compareSchema = z
  .object({
    items: z
      .array(z.object({ pharmacyId, catalogId }).strict(), text('Choose the results to compare.'))
      .min(1, 'Choose the results to compare.')
      .max(8, 'Too many results were sent.'),
    origin: coordsSchema.optional(),
    purpose: z.enum(['select', 'view'], { error: 'The purpose must be select or view.' }),
  })
  .strict();

export const detailsSchema = z.object({ term: termField, origin: originSchema.optional() }).strict();

export const directionsSchema = z
  .object({
    pharmacyId,
    origin: originSchema,
    mode: z.enum(['driving', 'walking', 'transit'], { error: 'The travel mode must be driving, walking or transit.' }).optional(),
  })
  .strict();

export const pharmacyIdParam = pharmacyId;

export type SearchBody = z.infer<typeof searchSchema>;
export type CompareBody = z.infer<typeof compareSchema>;
export type DetailsBody = z.infer<typeof detailsSchema>;
export type DirectionsBody = z.infer<typeof directionsSchema>;
export type OriginBody = z.infer<typeof originSchema>;

import { z } from 'zod';
import { emailSchema } from './credentials';

/**
 * Pharmacy payload schemas (plan T019). Constraints follow data-model.md Pharmacy.name (2 to 120
 * characters), Pharmacy.phone (validated format), Pharmacy.contactEmail (optional), Pharmacy.address
 * (line1, city, state, postalCode all required), Pharmacy.licenseNumber (format-validated),
 * Pharmacy.accessibilityClaimed (yes | no | unknown, default unknown), and
 * VerificationRequest.reason / overrideReason (3 to 1000 characters, per contracts/openapi.yaml).
 */
export const accessibilitySchema = z.enum(['yes', 'no', 'unknown'], { error: 'Choose yes, no or unknown.' });

export const addressSchema = z
  .object({
    line1: z.string({ error: 'Enter the street address.' }).trim().min(1, 'Enter the street address.').max(120, 'Street address is too long (120 characters at most).'),
    city: z.string({ error: 'Enter the city.' }).trim().min(1, 'Enter the city.').max(80, 'City is too long (80 characters at most).'),
    state: z.string({ error: 'Enter the state.' }).trim().min(1, 'Enter the state.').max(40, 'State is too long (40 characters at most).'),
    postalCode: z.string({ error: 'Enter the postal code.' }).trim().min(1, 'Enter the postal code.').max(12, 'Postal code is too long (12 characters at most).'),
  })
  .strict();

export const nameSchema = z
  .string({ error: 'Enter the pharmacy name.' })
  .trim()
  .min(2, 'Pharmacy name needs at least 2 characters.')
  .max(120, 'Pharmacy name is too long (120 characters at most).');

export const phoneSchema = z
  .string({ error: 'Enter a phone number.' })
  .trim()
  .max(30, 'Phone number is too long.')
  .refine((v) => /^[+()\-.\s0-9]+$/.test(v) && (v.match(/\d/g) ?? []).length >= 7 && (v.match(/\d/g) ?? []).length <= 15, {
    message: 'Enter a valid phone number (7 to 15 digits).',
  });

export const licenseNumberSchema = z
  .string({ error: 'Enter the license number.' })
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9\-/]{3,31}$/, 'Enter a valid license number (4 to 32 letters, numbers, dashes or slashes).');

export const contactEmailSchema = emailSchema;

/** Fields of the registration form (the document is validated separately). */
export const registrationFieldsSchema = z
  .object({
    name: nameSchema,
    phone: phoneSchema,
    contactEmail: z.preprocess((v) => (v === '' || v === null ? undefined : v), contactEmailSchema.optional()),
    address: addressSchema,
    licenseNumber: licenseNumberSchema,
    accessibility: z.preprocess((v) => (v === '' || v === undefined || v === null ? 'unknown' : v), accessibilitySchema),
  })
  .strict();

/** PATCH /api/pharmacy body. Unknown fields (name, licenseNumber ...) are rejected with 422. */
export const profileEditSchema = z
  .object({
    phone: phoneSchema.optional(),
    contactEmail: contactEmailSchema.nullable().optional(),
    accessibility: accessibilitySchema.optional(),
    address: addressSchema.optional(),
    confirmWillHide: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'confirmWillHide').length > 0, { message: 'Nothing to change.' });

const reasonSchema = z.string().trim().min(3, 'Give a reason (at least 3 characters).').max(1000, 'Reason is too long (1000 characters at most).');

export const decisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject'], { error: 'Choose approve or reject.' }),
    reason: reasonSchema.optional(),
    overrideReason: reasonSchema.optional(),
  })
  .strict();

export const revokeSchema = z.object({ reason: reasonSchema }).strict();

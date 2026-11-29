import { z } from 'zod';

/**
 * Credentials schemas (plan T018). Email: data-model.md Account.email (case-insensitive, at most
 * 254 characters). Password: data-model.md "Account - Password rule" (8 to 128 characters, at least one
 * uppercase letter, one number and one special character).
 */
export const PASSWORD_RULE_TEXT =
  'At least 8 characters, with an uppercase letter, a number and a special character (not a letter or number).';

/** Returns the list of rules a password fails (empty when acceptable). */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 8) problems.push('Use at least 8 characters.');
  if (password.length > 128) problems.push('Use at most 128 characters.');
  if (!/\p{Lu}/u.test(password)) problems.push('Include an uppercase letter.');
  if (!/\p{Nd}/u.test(password)) problems.push('Include a number.');
  if (!/[^\p{L}\p{N}]/u.test(password)) problems.push('Include a special character (not a letter or number).');
  return problems;
}

export const emailSchema = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .max(254, 'Email is too long (254 characters at most).')
  .pipe(z.email({ error: 'Enter a valid email address.' }))
  .transform((v) => v.toLowerCase());

export const passwordSchema = z.string({ error: 'Enter a password.' }).superRefine((value, ctx) => {
  for (const message of passwordProblems(value)) ctx.addIssue({ code: 'custom', message });
});

export const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema }).strict();

/** Login only checks presence: the stored hash decides, and the message must stay generic. */
export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(128, 'Password is too long.'),
  })
  .strict();

export const codeSchema = z.string({ error: 'Enter the 6-digit code.' }).trim().regex(/^[0-9]{6}$/, 'Enter the 6-digit code.');

export const emailCodeSchema = z.object({ email: emailSchema, code: codeSchema }).strict();

export const resendSchema = z
  .object({ email: emailSchema, purpose: z.enum(['confirm_email', 'reset_password'], { error: 'Unknown purpose.' }) })
  .strict();

export const resetRequestSchema = z.object({ email: emailSchema }).strict();

export const resetConfirmSchema = z.object({ email: emailSchema, code: codeSchema, newPassword: passwordSchema }).strict();

import type { ZodType } from 'zod';
import { validationError } from '@/shared/errors';

/** Request-body parsing with zod; failures become 422 with per-field messages (plan T034). */
const MAX_JSON_BYTES = 64 * 1024;

export function issuesToFields(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_';
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}

export function parseWith<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw validationError('Some details are not valid. Check the highlighted fields.', issuesToFields(result.error.issues as never));
  }
  return result.data;
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES) throw validationError('The request is too large.');
  let value: unknown;
  try {
    value = text === '' ? {} : JSON.parse(text);
  } catch {
    throw validationError('The request body is not valid JSON.');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw validationError('The request body must be a JSON object.');
  return parseWith(schema, value);
}

export async function readForm(req: Request): Promise<FormData> {
  try {
    return await req.formData();
  } catch {
    throw validationError('The form upload could not be read.');
  }
}

export function formString(form: FormData, name: string): string | undefined {
  const v = form.get(name);
  return typeof v === 'string' ? v : undefined;
}

// ---------- feature 002 request-shape checks (business rules stay in L3) ----------
import { z } from 'zod';

export const catalogQuerySchema = z.object({
  q: z.string().max(120, 'Search text must be at most 120 characters.').default(''),
  cursor: z
    .string()
    .regex(/^[0-9]{1,6}$/, 'The page cursor is not valid.')
    .nullable()
    .default(null),
});

export const catalogIdSchema = z.string().regex(/^PF-[0-9]{6}$/, 'The catalog ID is not valid. It looks like PF-000123.');

export function parseQuery<T>(req: Request, schema: z.ZodType<T>, names: string[]): T {
  const params = new URL(req.url).searchParams;
  const raw: Record<string, string | null> = {};
  for (const n of names) raw[n] = params.get(n);
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== undefined));
  return parseWith(schema, cleaned);
}

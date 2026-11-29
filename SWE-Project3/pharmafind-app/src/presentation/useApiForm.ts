'use client';

import { useCallback, useState } from 'react';
import type { ZodType } from 'zod';
import { ApiError } from './api-client';
import type { SummaryItem } from './components/ErrorSummary';

/**
 * Shared form state for pages (plan T066 to T068): busy flag, per-field errors and a top-level message.
 * Client-side zod validation only gives early feedback; the server validates again (research: L1 holds no
 * business rules).
 */
export const fieldId = (key: string) => key.replace(/[.\s]/g, '-');

export function useApiForm() {
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const reset = useCallback(() => {
    setFields({});
    setMessage(null);
  }, []);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setFields({});
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError) {
        setFields(e.fields);
        setMessage(Object.keys(e.fields).length > 0 ? null : e.message);
      } else {
        setMessage('Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }, []);

  const validate = useCallback(<T,>(schema: ZodType<T>, values: unknown): T | null => {
    const r = schema.safeParse(values);
    if (r.success) return r.data;
    const f: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const key = issue.path.length ? issue.path.map(String).join('.') : '_';
      if (!(key in f)) f[key] = issue.message;
    }
    setFields(f);
    setMessage(null);
    return null;
  }, []);

  const summary: SummaryItem[] = [
    ...Object.entries(fields).map(([k, m]) => ({ fieldId: k === '_' ? undefined : fieldId(k), message: m })),
    ...(message ? [{ message }] : []),
  ];

  return { busy, fields, message, summary, run, validate, reset, setFields, setMessage };
}

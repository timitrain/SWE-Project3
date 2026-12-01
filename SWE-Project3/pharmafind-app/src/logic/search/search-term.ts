import type { AppConfig } from '@/shared/config';
import { validationError } from '@/shared/errors';

/**
 * Search term rules (FR-002, research R-02). The term is user input, not feed data, so trimming and collapsing
 * spaces is fine. Cites data-model.md SearchRequest.term: 2 to 60 characters, at least one letter or digit,
 * only letters, digits, spaces and - ' . / ( ) %.
 */
const ALLOWED = /^[\p{L}\p{N} '.\-/()%]+$/u;
const HAS_ALNUM = /[\p{L}\p{N}]/u;
const ASK = 'Enter the name of a medicine, brand or generic, for example ibuprofen or Allerclear.';

export function normalizeTerm(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Returns the normalized term, or throws a validation error whose message asks for a medicine name. */
export function validateTerm(raw: string, config: Pick<AppConfig, 'termMinLength' | 'termMaxLength'>): string {
  const term = normalizeTerm(raw);
  const fail = (message: string) => validationError(message, { term: message });
  if (term.length === 0) throw fail(`${ASK} The search cannot be empty.`);
  if (term.length < config.termMinLength) throw fail(`${ASK} Type at least ${config.termMinLength} characters.`);
  if (term.length > config.termMaxLength) throw fail(`The search is too long. Use at most ${config.termMaxLength} characters.`);
  if (!ALLOWED.test(term) || !HAS_ALNUM.test(term)) throw fail(`${ASK} Use letters and numbers only.`);
  return term;
}

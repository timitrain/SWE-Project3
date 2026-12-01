import { createHash } from 'node:crypto';

/**
 * Structured logger with redaction (plan T016, research R-15, FR-009).
 * Never logs passwords, codes, tokens, email bodies or file contents; account IDs are short hashes.
 */
export type LogLevel = 'info' | 'warn' | 'error';
export type LogSink = (line: string) => void;

const REDACT_KEYS =
  /pass(word)?|secret|pepper|token|authorization|cookie|^code$|codehash|^body$|content|bytes|hash$|session|credential|accesskey|cipher|^(lat|lng|latitude|longitude|origin|address|line1|postalcode|term|q)$/i;

export function shortHash(id: string): string {
  return createHash('sha256').update(id).digest('hex').slice(0, 10);
}

function scrubString(value: string): string {
  return value.replace(/\b\d{6}\b/g, '[redacted]').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export interface Logger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export function createLogger(sink: LogSink = (line) => process.stdout.write(line + '\n')): Logger {
  const write = (level: LogLevel, event: string, fields?: Record<string, unknown>) => {
    const line = JSON.stringify({ level, event, ...(fields ? (redact(fields) as object) : {}) });
    sink(line);
  };
  return {
    info: (e, f) => write('info', e, f),
    warn: (e, f) => write('warn', e, f),
    error: (e, f) => write('error', e, f),
  };
}

/** Logger that keeps lines in memory (tests, log-redaction checks). */
export function createMemoryLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  return { logger: createLogger((l) => lines.push(l)), lines };
}

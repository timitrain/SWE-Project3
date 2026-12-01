/**
 * Typed environment configuration (plan T012). Defaults come from research R-03/R-04/R-06/R-07/R-11.
 * Secrets are read lazily and must be present outside tests.
 */
export interface AppConfig {
  demoMode: boolean;
  adapterMode: 'mock';
  sessionSecret: string;
  codePepper: string;
  cronSecret: string;
  feedSecret: string;
  seedPassword: string;
  sessionHours: number;
  codeTtlMinutes: number;
  maxCodeAttempts: number;
  maxLoginFailures: number;
  lockMinutes: number;
  unconfirmedTtlHours: number;
  maxDocumentBytes: number;
  geocodeRetryMinutes: number;
  emailRetryMinutes: number;
  adapterTimeoutMs: number;
  /** Feature 002 (data-model.md "Additive changes to feature 001" AppConfig). */
  maxCsvBytes: number;
  maxCsvRows: number;
  feedMinIntervalMinutes: number;
  feedMaxIntervalMinutes: number;
  catalogRetryMinutes: number;
  staleHours: number;
  /** Feature 003 (data-model.md "Configuration values (additions to AppConfig)"). */
  publicRateLimit: { windowSeconds: number; search: number; other: number; directions: number };
  searchPageSize: number;
  compareMin: number;
  compareMax: number;
  termMinLength: number;
  termMaxLength: number;
  regionCenter: { lat: number; lng: number };
  regionRadiusMiles: number;
  /** Mock Directions adapter only: transit has no route beyond this straight-line distance. */
  transitMaxMiles: number;
  /** Demo-mode "Use demo location": fixed coordinates inside the demo city. */
  demoLocation: { lat: number; lng: number };
  rateLimit: {
    windowSeconds: number;
    signup: number;
    codeRequest: number;
    codeGuess: number;
    login: number;
  };
}

const MB = 1024 * 1024;

export const defaultConfig: Omit<AppConfig, 'sessionSecret' | 'codePepper' | 'cronSecret' | 'feedSecret'> = {
  demoMode: false,
  adapterMode: 'mock',
  seedPassword: 'Demo-Pass1!',
  sessionHours: 2,
  codeTtlMinutes: 15,
  maxCodeAttempts: 5,
  maxLoginFailures: 5,
  lockMinutes: 15,
  unconfirmedTtlHours: 24,
  maxDocumentBytes: 4 * MB,
  geocodeRetryMinutes: 15,
  emailRetryMinutes: 5,
  adapterTimeoutMs: 3000,
  maxCsvBytes: 4 * MB,
  maxCsvRows: 10_000,
  feedMinIntervalMinutes: 15,
  feedMaxIntervalMinutes: 1440,
  catalogRetryMinutes: 60,
  staleHours: 24,
  publicRateLimit: { windowSeconds: 60, search: 30, other: 120, directions: 30 },
  searchPageSize: 20,
  compareMin: 2,
  compareMax: 4,
  termMinLength: 2,
  termMaxLength: 60,
  regionCenter: { lat: 32.81, lng: -96.78 },
  regionRadiusMiles: 40,
  transitMaxMiles: 15,
  demoLocation: { lat: 32.8112, lng: -96.7855 },
  rateLimit: { windowSeconds: 600, signup: 10, codeRequest: 10, codeGuess: 30, login: 30 },
};

function requireSecret(env: NodeJS.ProcessEnv, name: string, minLength: number): string {
  const value = env[name];
  if (!value || value.length < minLength) {
    if (env.NODE_ENV === 'test') return `test-${name.toLowerCase()}-0123456789abcdef0123456789abcdef`;
    throw new Error(`Missing or too short environment variable ${name} (need at least ${minLength} characters)`);
  }
  return value;
}

function positiveInt(value: string | undefined, fallback: number): number {
  if (!value || !/^[0-9]{1,6}$/.test(value)) return fallback;
  const n = Number.parseInt(value, 10);
  return n > 0 ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<AppConfig> = {}): AppConfig {
  const base: AppConfig = {
    ...defaultConfig,
    demoMode: env.DEMO_MODE === 'true',
    adapterMode: 'mock',
    sessionSecret: requireSecret(env, 'SESSION_SECRET', 32),
    codePepper: requireSecret(env, 'CODE_PEPPER', 32),
    cronSecret: requireSecret(env, 'CRON_SECRET', 8),
    feedSecret: requireSecret(env, 'FEED_SECRET', 32),
    seedPassword: env.DEMO_SEED_PASSWORD && env.DEMO_SEED_PASSWORD.length > 0 ? env.DEMO_SEED_PASSWORD : defaultConfig.seedPassword,
    publicRateLimit: {
      ...defaultConfig.publicRateLimit,
      search: positiveInt(env.PUBLIC_RATE_SEARCH, defaultConfig.publicRateLimit.search),
      other: positiveInt(env.PUBLIC_RATE_OTHER, defaultConfig.publicRateLimit.other),
      directions: positiveInt(env.PUBLIC_RATE_DIRECTIONS, defaultConfig.publicRateLimit.directions),
    },
  };
  return {
    ...base,
    ...overrides,
    rateLimit: { ...base.rateLimit, ...(overrides.rateLimit ?? {}) },
    publicRateLimit: { ...base.publicRateLimit, ...(overrides.publicRateLimit ?? {}) },
  };
}

// Test environment: mock adapters only, demo mode on, fixed secrets (never real credentials).
process.env.DEMO_MODE = 'true';
process.env.ADAPTER_MODE = 'mock';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';
process.env.CODE_PEPPER = 'test-code-pepper-0123456789abcdef0123456789';
process.env.CRON_SECRET = 'test-cron-secret';
process.env.FEED_SECRET = 'test-feed-secret-0123456789abcdef0123456789';
process.env.DEMO_SEED_PASSWORD = 'Demo-Pass1!';
